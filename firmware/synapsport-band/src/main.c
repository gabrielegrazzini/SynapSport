/*
 * SynapSport band - firmware (protocollo BLE v1)
 *
 * - Legge accelerometro e giroscopio della XIAO nRF52840 Sense a 50 Hz
 *   e li invia alla web app via Bluetooth Low Energy (notifiche GATT).
 * - Riceve dalla web app i comandi di vibrazione (turno, corretta, sbagliata).
 * - Pulsante su D0: serve solo ad accendere e spegnere (tenuto 1 s = spento,
 *   pressione da spento = acceso). Non fa vibrare il motorino.
 * - LED: verde = acceso, blu = collegato alla web app, rosso = batteria in carica,
 *   rosso lampeggiante = errore grave.
 *
 * Il formato dei pacchetti e gli UUID sono descritti in README.md e devono
 * restare allineati con src/modules/sensors/bleBand.ts nella web app.
 */

#include <math.h>
#include <string.h>

#include <zephyr/kernel.h>
#include <zephyr/fatal.h>
#include <zephyr/device.h>
#include <zephyr/drivers/gpio.h>
#include <zephyr/drivers/sensor.h>
#include <zephyr/sys/byteorder.h>
#include <zephyr/sys/poweroff.h>
#include <zephyr/bluetooth/bluetooth.h>
#include <zephyr/bluetooth/conn.h>
#include <zephyr/bluetooth/gatt.h>
#include <zephyr/bluetooth/hci.h>
#include <zephyr/bluetooth/uuid.h>

/* ------------------------------------------------------------------------- */
/* Hardware                                                                  */
/* ------------------------------------------------------------------------- */

static const struct gpio_dt_spec motor =
	GPIO_DT_SPEC_GET(DT_PATH(zephyr_user), motor_gpios);
static const struct gpio_dt_spec button =
	GPIO_DT_SPEC_GET(DT_PATH(zephyr_user), button_gpios);
static const struct gpio_dt_spec charge =
	GPIO_DT_SPEC_GET(DT_PATH(zephyr_user), charge_gpios);

/* L'IMU della Sense e' descritta nel devicetree della scheda. A seconda della
 * versione di Zephyr il "compatible" cambia: proviamo entrambi. */
#if DT_HAS_COMPAT_STATUS_OKAY(st_lsm6dsl)
#define IMU_NODE DT_COMPAT_GET_ANY_STATUS_OKAY(st_lsm6dsl)
#elif DT_HAS_COMPAT_STATUS_OKAY(st_lsm6ds3tr_c)
#define IMU_NODE DT_COMPAT_GET_ANY_STATUS_OKAY(st_lsm6ds3tr_c)
#else
#error "IMU non trovata: compila con la board xiao_ble/nrf52840/sense"
#endif

static const struct device *const imu = DEVICE_DT_GET(IMU_NODE);

/* LED della scheda (vedi update_leds) */
static const struct gpio_dt_spec led_red = GPIO_DT_SPEC_GET(DT_ALIAS(led0), gpios);
static const struct gpio_dt_spec led_green = GPIO_DT_SPEC_GET(DT_ALIAS(led1), gpios);
static const struct gpio_dt_spec led_blue = GPIO_DT_SPEC_GET(DT_ALIAS(led2), gpios);

#define SAMPLE_PERIOD_MS 20 /* 50 Hz */
#define LONG_PRESS_MS    1000
#define DEBOUNCE_MS      30

/* ------------------------------------------------------------------------- */
/* Protocollo BLE v1                                                         */
/* ------------------------------------------------------------------------- */

#define PROTOCOL_VERSION 1

/* d9c7xxxx-eb63-4a7e-87c9-a3ce9460e968 */
#define SYNAP_UUID(n) BT_UUID_128_ENCODE((0xd9c70000 + (n)), 0xeb63, 0x4a7e, 0x87c9, 0xa3ce9460e968)

static const struct bt_uuid_128 svc_uuid = BT_UUID_INIT_128(SYNAP_UUID(1));
static const struct bt_uuid_128 imu_uuid = BT_UUID_INIT_128(SYNAP_UUID(2));
static const struct bt_uuid_128 haptic_uuid = BT_UUID_INIT_128(SYNAP_UUID(3));

enum haptic_pattern {
	HAPTIC_TURN = 1,
	HAPTIC_CORRECT = 2,
	HAPTIC_INCORRECT = 3,
};

/*
 * Pacchetto IMU, 16 byte little-endian:
 *   [0]     u8  versione protocollo (1)
 *   [1]     u8  flag (bit0 = pulsante premuto)
 *   [2..3]  u16 numero di sequenza
 *   [4..9]  i16 accelerazione x,y,z in milli-g
 *   [10..15]i16 velocita' angolare x,y,z in decimi di grado/s
 */
struct __packed imu_packet {
	uint8_t version;
	uint8_t flags;
	uint16_t seq;
	int16_t accel_mg[3];
	int16_t gyro_ddps[3];
};

static struct bt_conn *current_conn;
static bool imu_notify_enabled;

K_MSGQ_DEFINE(haptic_q, sizeof(uint8_t), 8, 1);

static ssize_t haptic_write(struct bt_conn *conn, const struct bt_gatt_attr *attr,
			    const void *buf, uint16_t len, uint16_t offset, uint8_t flags)
{
	if (offset != 0 || len != 1) {
		return BT_GATT_ERR(BT_ATT_ERR_INVALID_ATTRIBUTE_LEN);
	}
	uint8_t pattern = ((const uint8_t *)buf)[0];

	if (pattern < HAPTIC_TURN || pattern > HAPTIC_INCORRECT) {
		return BT_GATT_ERR(BT_ATT_ERR_VALUE_NOT_ALLOWED);
	}
	k_msgq_put(&haptic_q, &pattern, K_NO_WAIT);
	return len;
}

static void imu_ccc_changed(const struct bt_gatt_attr *attr, uint16_t value)
{
	imu_notify_enabled = (value == BT_GATT_CCC_NOTIFY);
}

BT_GATT_SERVICE_DEFINE(synap_svc,
	BT_GATT_PRIMARY_SERVICE(&svc_uuid),
	BT_GATT_CHARACTERISTIC(&imu_uuid.uuid, BT_GATT_CHRC_NOTIFY,
			       BT_GATT_PERM_NONE, NULL, NULL, NULL),
	BT_GATT_CCC(imu_ccc_changed, BT_GATT_PERM_READ | BT_GATT_PERM_WRITE),
	BT_GATT_CHARACTERISTIC(&haptic_uuid.uuid,
			       BT_GATT_CHRC_WRITE | BT_GATT_CHRC_WRITE_WITHOUT_RESP,
			       BT_GATT_PERM_WRITE, NULL, haptic_write, NULL),
);

static const struct bt_data ad[] = {
	BT_DATA_BYTES(BT_DATA_FLAGS, (BT_LE_AD_GENERAL | BT_LE_AD_NO_BREDR)),
	BT_DATA_BYTES(BT_DATA_UUID128_ALL, SYNAP_UUID(1)),
};

static const struct bt_data sd[] = {
	BT_DATA(BT_DATA_NAME_COMPLETE, CONFIG_BT_DEVICE_NAME, sizeof(CONFIG_BT_DEVICE_NAME) - 1),
};

static void start_advertising(void)
{
#ifdef BT_LE_ADV_CONN_FAST_1
	int err = bt_le_adv_start(BT_LE_ADV_CONN_FAST_1, ad, ARRAY_SIZE(ad), sd, ARRAY_SIZE(sd));
#else
	int err = bt_le_adv_start(BT_LE_ADV_CONN, ad, ARRAY_SIZE(ad), sd, ARRAY_SIZE(sd));
#endif
	if (err && err != -EALREADY) {
		printk("Advertising non avviato (%d)\n", err);
	}
}

static void on_connected(struct bt_conn *conn, uint8_t err)
{
	if (err) {
		return;
	}
	current_conn = bt_conn_ref(conn);
	uint8_t pattern = HAPTIC_CORRECT; /* conferma tattile: collegato */
	k_msgq_put(&haptic_q, &pattern, K_NO_WAIT);
}

static void on_disconnected(struct bt_conn *conn, uint8_t reason)
{
	if (current_conn) {
		bt_conn_unref(current_conn);
		current_conn = NULL;
	}
	imu_notify_enabled = false;
}

static void on_recycled(void)
{
	start_advertising();
}

BT_CONN_CB_DEFINE(conn_callbacks) = {
	.connected = on_connected,
	.disconnected = on_disconnected,
	.recycled = on_recycled,
};

/* ------------------------------------------------------------------------- */
/* Motorino                                                                  */
/* ------------------------------------------------------------------------- */

static void pulse(int on_ms, int off_ms)
{
	gpio_pin_set_dt(&motor, 1);
	k_msleep(on_ms);
	gpio_pin_set_dt(&motor, 0);
	if (off_ms) {
		k_msleep(off_ms);
	}
}

/* Errore grave: spegne il motorino e fa lampeggiare il LED rosso
 * (numero di lampeggi = codice dell'errore + 1). Non ritorna. */
void k_sys_fatal_error_handler(unsigned int reason, const struct arch_esf *esf)
{
	ARG_UNUSED(esf);
	gpio_pin_set_dt(&motor, 0);
	gpio_pin_set_dt(&led_green, 0);
	gpio_pin_set_dt(&led_blue, 0);
	while (1) {
		for (unsigned int i = 0; i <= reason && i < 10; i++) {
			gpio_pin_set_dt(&led_red, 1);
			k_busy_wait(200000);
			gpio_pin_set_dt(&led_red, 0);
			k_busy_wait(200000);
		}
		k_busy_wait(1500000);
	}
}

static void haptic_thread(void)
{
	uint8_t pattern;

	while (1) {
		k_msgq_get(&haptic_q, &pattern, K_FOREVER);
		switch (pattern) {
		case HAPTIC_TURN:
			pulse(200, 0);
			break;
		case HAPTIC_CORRECT:
			pulse(80, 80);
			pulse(80, 0);
			break;
		case HAPTIC_INCORRECT:
			pulse(500, 0);
			break;
		default:
			pulse(150, 0);
			break;
		}
	}
}

K_THREAD_DEFINE(haptic_tid, 768, haptic_thread, NULL, NULL, NULL, 5, 0, 0);

/* ------------------------------------------------------------------------- */
/* IMU                                                                       */
/* ------------------------------------------------------------------------- */

static int16_t to_i16(double v)
{
	if (v > 32767.0) {
		return 32767;
	}
	if (v < -32768.0) {
		return -32768;
	}
	return (int16_t)lround(v);
}

static bool imu_init(void)
{
	/* Avvio ritardato (zephyr,deferred-init nell'overlay) */
	k_msleep(200);
	int err = device_init(imu);

	if ((err && err != -EALREADY) || !device_is_ready(imu)) {
		printk("IMU non pronta (%d)\n", err);
		return false;
	}
	struct sensor_value odr = {.val1 = 104, .val2 = 0};

	sensor_attr_set(imu, SENSOR_CHAN_ACCEL_XYZ, SENSOR_ATTR_SAMPLING_FREQUENCY, &odr);
	sensor_attr_set(imu, SENSOR_CHAN_GYRO_XYZ, SENSOR_ATTR_SAMPLING_FREQUENCY, &odr);
	return true;
}

static void send_imu_sample(bool button_down)
{
	static uint16_t seq;
	struct sensor_value acc[3], gyr[3];

	if (sensor_sample_fetch(imu) != 0 ||
	    sensor_channel_get(imu, SENSOR_CHAN_ACCEL_XYZ, acc) != 0 ||
	    sensor_channel_get(imu, SENSOR_CHAN_GYRO_XYZ, gyr) != 0) {
		return;
	}

	struct imu_packet pkt = {
		.version = PROTOCOL_VERSION,
		.flags = button_down ? 0x01 : 0x00,
		.seq = sys_cpu_to_le16(seq++),
	};

	for (int i = 0; i < 3; i++) {
		/* m/s^2 -> milli-g ; rad/s -> decimi di grado/s */
		double mg = sensor_value_to_double(&acc[i]) * 1000.0 / 9.80665;
		double ddps = sensor_value_to_double(&gyr[i]) * 572.957795;

		pkt.accel_mg[i] = sys_cpu_to_le16(to_i16(mg));
		pkt.gyro_ddps[i] = sys_cpu_to_le16(to_i16(ddps));
	}

	if (current_conn && imu_notify_enabled) {
		/* attrs[1] = dichiarazione della caratteristica IMU */
		bt_gatt_notify(current_conn, &synap_svc.attrs[1], &pkt, sizeof(pkt));
	}
}

/* ------------------------------------------------------------------------- */
/* Pulsante e spegnimento                                                    */
/* ------------------------------------------------------------------------- */

static bool button_pressed(void)
{
	return gpio_pin_get_dt(&button) > 0;
}

static void wait_release(void)
{
	while (button_pressed()) {
		k_msleep(10);
	}
	k_msleep(DEBOUNCE_MS);
}

static void power_off(void)
{
	if (current_conn) {
		bt_conn_disconnect(current_conn, BT_HCI_ERR_REMOTE_USER_TERM_CONN);
	}

	gpio_pin_set_dt(&motor, 0);
	gpio_pin_set_dt(&led_red, 0);
	gpio_pin_set_dt(&led_green, 0);
	gpio_pin_set_dt(&led_blue, 0);

	/* Se il pulsante e' ancora premuto, la scheda si risveglierebbe subito */
	wait_release();
	gpio_pin_set_dt(&motor, 0);

	/* Il pin del pulsante diventa la sorgente di risveglio dal System OFF */
	gpio_pin_interrupt_configure_dt(&button, GPIO_INT_LEVEL_ACTIVE);
	sys_poweroff();
}

/* ------------------------------------------------------------------------- */
/* LED di stato                                                              */
/* ------------------------------------------------------------------------- */

/* Blu = collegato alla web app; altrimenti rosso = in carica; altrimenti verde = acceso.
 * La carica viene considerata solo se stabile per 1 s (senza batteria il pin oscilla). */
static void update_leds(int64_t now)
{
	static int64_t charge_since = -1;
	bool charging_now = gpio_pin_get_dt(&charge) > 0;

	if (!charging_now) {
		charge_since = -1;
	} else if (charge_since < 0) {
		charge_since = now;
	}
	bool charging = charge_since >= 0 && now - charge_since >= 1000;
	bool connected = current_conn != NULL;

	gpio_pin_set_dt(&led_blue, connected);
	gpio_pin_set_dt(&led_red, !connected && charging);
	gpio_pin_set_dt(&led_green, !connected && !charging);
}

/* ------------------------------------------------------------------------- */
/* main                                                                      */
/* ------------------------------------------------------------------------- */

int main(void)
{
	if (!gpio_is_ready_dt(&motor) || !gpio_is_ready_dt(&button)) {
		return 0;
	}
	gpio_pin_configure_dt(&motor, GPIO_OUTPUT_INACTIVE);
	gpio_pin_configure_dt(&button, GPIO_INPUT);
	gpio_pin_configure_dt(&led_red, GPIO_OUTPUT_INACTIVE);
	gpio_pin_configure_dt(&led_green, GPIO_OUTPUT_INACTIVE);
	gpio_pin_configure_dt(&led_blue, GPIO_OUTPUT_INACTIVE);
	gpio_pin_configure_dt(&charge, GPIO_INPUT);
	gpio_pin_set_dt(&led_green, 1); /* acceso */

	/* Al risveglio il pulsante puo' essere ancora premuto */
	wait_release();

	bool imu_ok = imu_init();

	if (bt_enable(NULL) == 0) {
		start_advertising();
	} else {
		printk("Bluetooth non avviato\n");
	}

	int64_t pressed_since = -1;
	int64_t next_sample = k_uptime_get();
	int64_t next_blink = 0;

	while (1) {
		int64_t now = k_uptime_get();
		bool down = button_pressed();

		/* Gestione pulsante */
		if (down && pressed_since < 0) {
			pressed_since = now;
		} else if (down && now - pressed_since >= LONG_PRESS_MS) {
			power_off();
		} else if (!down && pressed_since >= 0) {
			pressed_since = -1; /* pressione breve: nessuna azione */
		}

		/* Campione IMU ogni 20 ms */
		if (imu_ok && now >= next_sample) {
			send_imu_sample(down);
			next_sample += SAMPLE_PERIOD_MS;
			if (next_sample < now) {
				next_sample = now + SAMPLE_PERIOD_MS;
			}
		}

		if (now >= next_blink) {
			update_leds(now);
			next_blink = now + 100;
		}

		k_msleep(5);
	}

	return 0;
}
