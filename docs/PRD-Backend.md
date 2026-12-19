# Garda Volt | PRD Backend Prototype 2

Status rancangan untuk ditinjau. Bagian 1 mendeskripsikan kode saat audit statis. Bagian berikutnya adalah target implementasi. Tidak ada perubahan runtime atau migrasi dalam dokumen ini.

## 1. Baseline dan kesenjangan

### Inventaris HTTP

Sumber utama adalah mount di `src/app.ts` dan tujuh router `src/modules/*/*.routes.ts`. Semua rute tabel memakai prefix `/api/v1`. OpenAPI tersedia terpisah di `/api/docs.json` dan `/api/docs`.

| Domain | Metode dan path relatif |
| --- | --- |
| Publik | GET /health, POST /auth/login, POST /auth/reset-password |
| Sesi | GET /auth/me, POST /auth/logout |
| Akun | PATCH /users/me, PATCH /users/me/password, POST /users/me/verify-password, POST /users/me/recovery-pin |
| Pengguna | GET dan POST /users, PATCH dan DELETE /users/:id |
| Gedung | GET dan POST /buildings, PATCH, PUT dan DELETE /buildings/:id, GET /buildings/:buildingId/overview |
| Foto | GET /buildings/:id/photos, GET /buildings/:id/photos/:key (WebP) |
| Node | GET dan POST /nodes, PATCH, PUT dan DELETE /nodes/:id |
| Perangkat | GET dan POST /devices, PATCH, PUT dan DELETE /devices/:id, POST dan PATCH /devices/:id/toggle, POST /devices/bulk-toggle |
| Jadwal | GET dan POST /schedules, PATCH dan DELETE /schedules/:id |
| Telemetri | GET /telemetry/summary?buildingId=B&hours=24 (1–720), GET /telemetry/logs?buildingId=B&limit=30 (1–100) |

Selain rute publik di tabel, gunakan autentikasi bearer. Pertahankan pembatasan peran, cakupan gedung dan rate limiter. Logs membaca ActivityLog, sedangkan summary membaca HourlyEnergyLog.

### Temuan yang memengaruhi implementasi

- `prisma/schema.prisma` menyimpan Building → ControllerNode → Device, unik (nodeId, channel). totalPorts default 4, validator node menerima 1–32. PATCH memeriksa kanal tertinggi, tetapi updateNodeStatus dari MQTT dapat menulis channels langsung. Firmware `smartbuilding-fw/src/main.cpp` masih MAX_CHANNELS 4, GPIO langsung, debounce tombol, state retained dan pengiriman ulang COMMAND_ACK saat reconnect. Belum ada PCF8575 atau pembacaan PZEM di sana.
- `src/utils/mqttTopics.ts` memakai basis `gardavolt/{buildingCode}/{hardwareUid}`. BE berlangganan suffix `+/state`, `telemetry`, `status` pada QoS 1. `src/config/mqtt.ts` memeriksa JSON dan Zod lalu menjalankan antrean serial. Status membawa online dan opsional channels, ip, rssi. State di `ch{n}/state` membawa ON/OFF, watt opsional, source opsional PHYSICAL_SWITCH atau COMMAND_ACK. Telemetry mewajibkan channels berisi pasangan ch dan watt unik per kanal. Paket meter saja ditolak, field alarm tambahan tidak diproses.
- `device.service.ts` menolak node offline sebelum menyimpan (409 CONTROLLER_OFFLINE, termasuk pemeriksaan awal bulk). Saat online, toggle menyimpan state, log dan mengirim device:updated sebelum publish ke `ch{n}/command` dengan QoS 1, retain false, state, correlationId dan timestamp. Kegagalan MQTT yang ditangani menghasilkan commandPublished false tanpa rollback. ACK belum dicocokkan, bisa mengubah lastToggledAt dan dipancarkan sebagai DASHBOARD tanpa log baru. PHYSICAL_SWITCH membuat log, termasuk risiko duplikasi saat replay.
- Saat OFF, updateDeviceState memberi 0 W. Saat ON, prioritasnya watt laporan, currentWatt positif lalu ratedWatt. Belum ada learnedWatt. `telemetry.service.ts` menulis currentWatt, mengakumulasi watt/60 Wh per sampel (asumsi 60 detik), lalu menghitung ulang total dan emit per kanal. Sampel tidak teratur atau duplikat dapat membiaskan energi dan memunculkan total parsial. Summary menjumlahkan Wh tetapi merata-ratakan avgWatt antarperangkat. Overview menjumlahkan currentWatt. Keduanya belum mewakili pengukuran meter jalur.
- FE `useBuildingStore` menyimpan liveTrend satu jam, satu titik terakhir per 10 detik dari waktu penerimaan. Rentang 15m/1h hilang saat reload. `usePowerTrend` meminta summary 24/168 jam untuk 24h/7h (kode 7h berarti tujuh hari). Tidak ada penyimpanan resolusi pendek, histori arus atau alarm meter di skema.
- `toggleBackendDevice` hanya membaca state. UI dapat menganggap perintah sudah diterapkan walau publish gagal. Store mencocokkan node:status.id sedangkan BE mengirim nodeId. Event node, device, telemetry dan device di logs membawa floorNumber ketika tipe FE mengharapkan floor. Overview.floors berisi grup meskipun tipe gedung FE mengharapkan label. FE menggunakan overview.devices dan daftar lantai gedung terpisah.

## 2. Tujuan dan pembagian modul

Satu ESP32 dengan expansion board 38 pin mengendalikan relay optocoupler 5 V 16 kanal melalui satu PCF8575 dan membaca 16 saklar melalui PCF8575 kedua. Satu PZEM-004T v3.0 mengukur total jalur. Inventaris juga mencakup level converter I2C 3,3–5 V, jack DC female, MCB 6 A 1P, lampu dan fitting, jumper, kabel, skun dan spacer. Komponen pasif tidak menjadi Device. Dokumen ini tidak menetapkan wiring, ambang proteksi atau pemutusan otomatis.

| Pemilik | Tanggung jawab target |
| --- | --- |
| Express di src/app.ts dan src/modules | Router → middleware auth/role/validasi Zod → controller tipis → service. Pertahankan auth, users, buildings, nodes, devices, schedules dan telemetry. Gunakan sendSuccess dan errorHandler bersama. |
| config/mqtt dan utils/mqttTopics | Koneksi, reconnect, parse dan build topik terpusat. Adapter memvalidasi versi payload dan identitas sebelum memanggil service. Jangan simpan string topik di DB. |
| nodes dan devices | Satu pemeriksaan kapasitas untuk HTTP dan status MQTT. Satu layanan perintah untuk single, bulk dan cron. Satu layanan laporan untuk ACK, saklar dan snapshot. |
| telemetry | Pisahkan ingest meter, fungsi atribusi murni, agregasi waktu dan query histori. Gunakan satu kalkulator total untuk REST dan Socket.IO. |
| alarms dan realtime/socket | Transisi alarm per meter. Publikasikan event hanya setelah transaksi sukses ke room gedung dan super admin. |
| config/prisma dan PostgreSQL | PrismaClient bersama, transaksi per node, kunci unik untuk idempotensi, indeks waktu untuk query dan retensi. |

## 3. Rancangan Prisma aditif

Nama dan tipe berikut merupakan usulan. Gunakan DateTime UTC, satuan eksplisit dan relasi balik Prisma. Id baru String cuid kecuali kunci gabungan. Aktifkan profil baru per node setelah provisioning. Jangan mengubah default untuk node lama.

| Entitas | Perubahan dan invariant |
| --- | --- |
| Building, ControllerNode | Pertahankan code, timezone, hardwareUid dan pemilik buildingId. Tambah profile String? dan activeBootId String? pada node. Profil P2 mensyaratkan totalPorts 16. Tolak mismatch status tanpa menurunkan kapasitas. |
| Device | Pertahankan state, currentWatt, ratedWatt. Tambah learnedWatt Float?, calibratedAt DateTime?, calibrationCount Int default 0, wattSource String?, reportedState DeviceState?, reportedAt DateTime?, lastSeq BigInt?. Unik (nodeId,channel) tetap berlaku. Reset kalibrasi saat beban diganti. |
| RelayCommand | correlationId String unik, deviceId FK, requestedState DeviceState, source TriggerSource, status String, issuedAt dan resolvedAt nullable untuk waktu selesai. Indeks (deviceId,issuedAt). Simpan sebelum publish. |
| RelayReport | nodeId FK, deviceId FK, bootId String, seq BigInt, state DeviceState, source String, correlationId String?, observedAt dan receivedAt. Unik (nodeId,bootId,seq) untuk stream laporan relay. Indeks (deviceId,observedAt). |
| Meter | nodeId FK unik untuk satu jalur P2, scope String dan enabled Boolean. Gedung diturunkan dari node. Validasi cakupan sebelum menggabungkan meter. |
| MeterSample | meterId FK, bootId String, seq BigInt, observedAt, receivedAt, powerW Float?, currentA Float?, voltageV Float?, frequencyHz Float?, powerFactor Float?, energyWh Decimal? kumulatif, alarm Boolean?, quality String. Unik (meterId,bootId,seq), indeks (meterId,observedAt). Ini sumber histori pendek. |
| MeterHour | PK (meterId,recordedHour), energyWh Decimal?, avgWatt Float?, avgCurrentA Float?, coveredSeconds Int. Simpan agregat sesudah sampel pendek kedaluwarsa. |
| HourlyEnergyLog | Pertahankan PK id dan unik (deviceId,recordedHour), sampleCount, avgWatt dan energyWh. Tambah attributionMethod String? dan coveredSeconds Int? untuk estimasi P2. |
| MeterAlarm | meterId FK, kind String, openedAt, clearedAt DateTime?, lastSeenAt, origin String. Indeks (meterId,openedAt), indeks unik parsial PostgreSQL (meterId,kind) saat clearedAt IS NULL. |
| Model lain | BuildingPhoto, User, AuthAuditLog, Schedule dan ActivityLog tetap kompatibel. Gunakan ActivityLog untuk aksi pengguna, jadwal dan perubahan fisik, terpisah dari histori daya. |

Jangan mengisi data lama dengan nol buatan. Gunakan FK restrict untuk histori baru sampai kebijakan arsip dan perilaku DELETE disepakati. Uji dampaknya pada cascade lama sebelum mengaktifkan profil. Simpan penanda urutan terakhir setelah pemangkasan sampel agar replay tidak menghitung ulang energi. Serialisasi BigInt sebagai string desimal pada batas JSON.

## 4. Protokol dan alur bisnis

Contoh berikut adalah body usulan, terpisah dari parser lama. Nama topik P2 dan konfigurasi broker masih terbuka. B, N, D dan M adalah ID ilustratif.

```json
{"version":2,"kind":"meter","bootId":"b1","seq":"42","observedAt":"2026-12-20T01:00:00Z","powerW":60,"currentA":0.31,"voltageV":220,"frequencyHz":50,"powerFactor":0.88,"energyWh":12450,"alarm":false,"quality":"OK"}
```

```json
{"version":2,"kind":"relay","bootId":"b1","seq":"43","observedAt":"2026-12-20T01:00:01Z","channel":16,"state":"ON","source":"PHYSICAL_SWITCH"}
```

1. Batasi ukuran paket sebelum JSON.parse. Validasi versi, kind, waktu, seq, sumber, angka finite nonnegatif dan faktor daya 0–1. Cocokkan buildingCode, hardwareUid, profil dan kanal 1–16 terdaftar. Tolak kanal topik yang berbeda dari body. Jangan menerima watt per kanal sebagai meter. Abaikan paket cacat atau identitas asing, hitung alasan penolakan tanpa mencatat rahasia. Pisahkan antrean terbatas per node.
2. Aktifkan sesi boot baru melalui handshake dan snapshot lengkap 16 kanal unik dengan batas urutan. Snapshot memulihkan keadaan tanpa mencatat 16 aksi manual. Abaikan boot lama, duplikat dan laporan kedaluwarsa. Minta snapshot bila ada celah urutan. Firmware melakukan debounce dan mengirim keadaan relay setelah aksi lokal, bukan instruksi toggle relatif. Perubahan fisik saat offline direkonsiliasi saat reconnect.
3. Pertahankan semantik state lama. Perintah baru berstatus pending sampai COMMAND_ACK membawa correlationId, device, target dan sesi yang sesuai. Simpan reportedState hanya dari laporan perangkat yang sah. PHYSICAL_SWITCH yang lebih baru mengalahkan target tertunda, menandai perintah superseded dan menulis satu ActivityLog saat transisi. Jangan publish balik. ACK usang tidak membalik state atau menggandakan log. Saat timeout atau publish gagal, tandai hasil, pertahankan reportedState terakhir dan minta sinkronisasi. Emit device:updated setelah commit.
4. Untuk meter, deduplikasi sebelum efek samping. Dalam satu transaksi kunci node, simpan sampel, gunakan keadaan relay pada observedAt, hitung atribusi dan agregat lalu evaluasi alarm. Sampel terlambat hanya boleh memperbaiki histori lewat perhitungan ulang idempoten. Jangan menimpa status hidup. Emit satu total konsisten untuk seluruh pembaruan kanal.
5. Alarm eksplisit true membuka satu insiden per meter dan jenis. True berulang memperbarui lastSeenAt. False valid menutup insiden. Nilai hilang, invalid atau stale tidak menghapus alarm. Lacak kehilangan data secara terpisah. Aturan ambang perangkat lunak hanya setelah ambang, histeresis dan durasi disetujui, dengan origin berbeda. Kirim alarm:changed saat transisi tanpa aksi relay otomatis.

### Kalibrasi dan atribusi

- Ambil median daya stabil sebelum dan sesudah tepat satu transisi terkonfirmasi. Gunakan sesudah dikurangi sebelum untuk ON dan kebalikannya untuk OFF. Tolak delta nonpositif, outlier, perubahan bersamaan, data stale, alarm atau sampel kurang. Setelah cukup pengulangan valid, simpan median delta sebagai learnedWatt beserta jumlah dan waktu. Jangan timpa ratedWatt.
- Untuk kanal ON terkonfirmasi, gunakan learnedWatt valid positif lalu ratedWatt positif. OFF bernilai 0. Tanpa bobot atau laporan terpercaya, tandai UNKNOWN dan nilai estimasi baru null. currentWatt lama tetap numerik dengan fallback 0 untuk UNKNOWN dan wattSource eksplisit. Jangan belajar dari estimasi.
- Usulan konservatif untuk total valid P dan jumlah bobot S positif adalah estimasi tiap kanal = bobot × min(1, P/S). Sisa P dikurangi jumlah estimasi menjadi unallocatedW. Jika S nol, seluruh P belum teratribusi. Contoh P 60 W dengan bobot 20 dan 30 W menyisakan 10 W. Pada P 40 W estimasinya 16 dan 24 W. Saat meter stale, tampilkan bobot sebagai estimasi tanpa menghasilkan energi terukur.
- Hitung energi total dari selisih penghitung Wh valid yang monoton. Saat reset, tandai diskontinuitas dan mulai baseline baru. Jika penghitung tidak tersedia, integrasikan daya rata-rata dua sampel × selang detik / 3600 hanya untuk jeda valid. Jangan memakai kedua metode untuk selang sama. Bagi selang di batas jam UTC dan transisi relay, alokasikan Wh sesuai proporsi daya termasuk sisa. Rata-rata W dan A berbobot waktu, simpan cakupan dan tandai celah. Jangan menjumlahkan MeterHour dan HourlyEnergyLog untuk jalur yang sama.

## 5. Kontrak HTTP dan Socket.IO

Semua contoh relatif terhadap `/api/v1`. Gunakan envelope `{"success":true,"data":{},"meta":{}}` dengan meta opsional. Error mengikuti `{"success":false,"error":{"code":"CONTROLLER_OFFLINE","message":"Controller offline"}}`. Validasi parameter, batasi rentang dan ukuran halaman, periksa akses gedung melalui relasi node untuk setiap query. Tolak ID lintas gedung seperti resource yang tidak ditemukan. Pembacaan tersedia untuk semua peran dalam cakupannya.

### Pertahankan klien lama

- PATCH atau POST /devices/D/toggle dengan `{"state":"ON"}` menghasilkan `{"success":true,"data":{"id":"D","state":"ON","commandPublished":true}}`. Pertahankan commandError bila publikasi gagal. POST /devices/bulk-toggle dengan `{"deviceIds":["D"],"state":"ON"}` menghasilkan array hasil yang sama per ID (1–100 unik). Tambahan opsional correlationId, commandStatus dan reportedState tidak mengubah arti state.
- GET /buildings/B/overview tetap mengirim nodes, devices, floors dan summary.totalCurrentWatts. Pertahankan jumlah currentWatt untuk kontrak lama. Tambahkan floorLabels dan summary.meterPowerW nullable hanya untuk cakupan gedung lengkap. Jangan menyamakan satu jalur dengan seluruh gedung tanpa verifikasi cakupan.
- GET /telemetry/summary?buildingId=B&hours=24 tetap menghasilkan array seperti `{"success":true,"data":[{"recordedHour":"2026-12-20T01:00:00Z","energyWh":60,"kWh":0.06,"avgWatt":30}]}`. Pertahankan arti rata-rata lama. Tambahkan meterAvgWatt, meterEnergyWh dan avgCurrentA opsional untuk cakupan valid. GET /telemetry/logs tetap berupa aktivitas.
- Pertahankan building:updated, schedule:triggered, device:updated, node:status dan telemetry:updated. Tambah alias id = nodeId pada node:status serta floor di samping floorNumber sesuai temuan bagian 1. Pertahankan deviceId, buildingId, currentWatt dan totalBuildingWatt numerik di telemetry:updated. Tambah totalBuildingCurrentA hanya bila tersedia untuk seluruh gedung, serta wattSource dan observedAt. Kirim meter:updated terpisah dengan buildingId dan data latest, termasuk ketika semua relay OFF. Jangan membuat device fiktif.
- Klien lama mengabaikan field baru. Untuk label estimasi, ACK sebenarnya, alarm dan pemulihan tren setelah reload, integrasi FE berikutnya harus membaca metadata baru serta menggabungkan histori dan event menurut waktu. Uji klien lama sebelum aktivasi.

### Endpoint usulan

Contoh kolom kanan adalah isi data di dalam envelope sukses. GET tanpa body. Timestamp UTC ISO 8601. Histori berurutan naik untuk rentang [from,to), dengan meta.nextCursor opsional. Hasil kosong berupa array kosong. Latest tanpa sampel mengembalikan data null.

| Request | Contoh data |
| --- | --- |
| GET /nodes/N/meter/latest | `{"nodeId":"N","meterId":"M","observedAt":"2026-12-20T01:00:00Z","powerW":60,"currentA":0.31,"energyWh":12450,"alarm":false,"quality":"OK","unallocatedW":10}` |
| GET /nodes/N/meter/history?from=2026-12-20T01:00:00Z&to=2026-12-20T02:00:00Z&resolution=short | `[{"timestamp":1797728400000,"powerW":60,"currentA":0.31,"quality":"OK"}]` |
| GET /nodes/N/relays | `[{"deviceId":"D","channel":16,"state":"ON","reportedState":"ON","source":"PHYSICAL_SWITCH","ratedWatt":32,"learnedWatt":30,"estimatedWatt":30,"wattSource":"LEARNED"}]` |
| GET /nodes/N/alarms?active=true | `[{"meterId":"M","kind":"PZEM","origin":"SENSOR","openedAt":"2026-12-20T01:05:00Z","clearedAt":null}]` |
| POST /devices/D/calibration dengan `{"action":"RECALCULATE"}` | `{"deviceId":"D","learnedWatt":30,"calibrationCount":5}` |

Histori mendukung short dan hourly. Agregasi hourly membaca MeterHour. Untuk latest, hitung kembali unallocatedW dari sampel dan laporan terkait atau simpan hasil saat ingest agar kalibrasi berikutnya tidak mengubah masa lalu. Kalibrasi hanya untuk SUPER_ADMIN atau BUILDING_ADMIN yang berwenang, memakai sampel tersimpan tanpa menyalakan beban. Kembalikan 409 INSUFFICIENT_SAMPLES jika belum cukup bukti. Catat pelaku dan perubahan kalibrasi dalam audit khusus, terpisah dari AuthAuditLog yang saat ini hanya mengenal LOGOUT.

## 6. Keputusan terbuka

| Penanggung jawab | Hal yang harus dikonfirmasi |
| --- | --- |
| Hardware dan firmware | Alamat kedua PCF8575, pin ESP32 untuk bus dan PZEM, pemetaan bit input → kanal → output, polaritas, tipe saklar, debounce dan kebijakan boot/offline. |
| Firmware dan BE | Struktur topik baru, versi payload, sesi boot, urutan snapshot, ACK dan timeout, satuan penghitung energi, bit alarm, perilaku reset dan sinkronisasi jam. |
| Operasi | Konfigurasi broker target, ACL, TLS, QoS, retain, LWT dan batas antrean. Jangan menyalin konfigurasi firmware lama sebagai konfigurasi P2. |
| Produk dan data | Cakupan jalur terhadap gedung, interval sampling dan histori pendek, retensi, agregasi, batas jeda, stale, toleransi waktu, arsip saat DELETE dan batas query. Interval buffer FE tidak menetapkan interval server. |
| Produk dan QA | Jumlah sampel, jendela stabil, ambang outlier, persetujuan rumus atribusi, kebijakan konflik manual/jadwal, ambang dan histeresis alarm serta prioritas notifikasi. |

## 7. Roadmap dan kriteria penerimaan

1. Bekukan fixture REST, Socket.IO dan MQTT lama. Sepakati keputusan hardware dan format v2 dengan firmware. Uji snapshot kanal 1–16 serta penolakan 0, 17, duplikat, payload rusak dan identitas asing.
2. Tambahkan skema nullable dan indeks di lingkungan uji. Verifikasi data lama, tenant, penghapusan, provisioning 16 port dan penolakan heartbeat empat port pada profil P2. Rilis dengan profil nonaktif.
3. Implementasikan layanan perintah dan laporan. Uji dashboard, bulk, jadwal, saklar saat offline, ACK terlambat, duplikasi retained, restart, publish gagal dan reconnect. Satu transisi manual menghasilkan satu log. Node dan kartu FE lama harus konsisten.
4. Aktifkan ingest meter dalam mode pembandingan tanpa mengubah output lama. Uji atribusi, reset counter, interval tak seragam, batas jam, semua OFF, alarm berulang dan stale. Jumlah atribusi dan sisa harus sama dengan total valid dalam toleransi pembulatan.
5. Rilis query, alias event dan OpenAPI bersama tes kontrak lintas gedung. Verifikasi histori 15m/1h dapat dimuat ulang melalui API dan summary 24/168 jam tetap sesuai fixture. Uji integrasi UI baru terpisah sebelum mengandalkan label estimasi atau konfirmasi fisik.
6. Pilot satu node. Pantau lag, replay, kehilangan sampel, selisih energi, timeout dan volume DB. Jika gagal, nonaktifkan profil dan konsumen v2, pertahankan tabel serta jalur lama tanpa migrasi balik destruktif.
