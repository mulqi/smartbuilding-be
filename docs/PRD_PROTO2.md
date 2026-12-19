# PRD Backend Prototype 2 — Garda Volt

**Status** — Rancangan implementasi untuk BE, FE `redesign` dan `smartbuilding-fw`. Kontrak target di bawah menjadi acuan integrasi P2. Nilai operasional usulan di §7 perlu diuji sebelum kontrak dikunci. Dokumen ini memperbarui ketentuan summary dalam [draf sebelumnya](PRD-Backend.md).

## 1. Tujuan dan ruang lingkup

Lanjutkan Prototype 1 pada layanan Express + TypeScript, Prisma + PostgreSQL, MQTT, Socket.IO dan Swagger yang sama. Gedung, akun, perangkat, jadwal dan histori P1 tetap dapat digunakan. Operator harus bisa membedakan daya jalur yang diukur, kontribusi perangkat yang diperkirakan, serta perintah yang sudah dijalankan relay.

Satu controller P2 menggunakan satu ESP32 Expansion Board 38-pin dan satu PZEM-004T v3.0 100A split core untuk seluruh jalur. Ekspansi mencakup 16 relay 5V optocoupler dan 16 saklar jungkit fisik melalui 2× PCF8575 I2C atau pasangan 74HC595/74HC165. Pilihan ekspander tidak mengubah nomor kanal logis 1–16.

| Dalam P2 | Pekerjaan lanjutan |
| --- | --- |
| Pengukuran jalur, atribusi daya perangkat, kalibrasi otomatis, alarm bawaan PZEM | Tarif dan biaya Rp/kWh, pengaturan ambang over-power kustom |
| Sinkronisasi relay, saklar fisik, jadwal, konfirmasi per kanal | Satu perintah MQTT massal 16 kanal, eksekusi atomik lintas relay |
| Histori 15 menit/1 jam, ringkasan per jam, kompatibilitas FE dan migrasi per node | Pengukuran langsung dengan sensor terpisah di setiap kanal |

**Ukuran keberhasilan** — Satu jalur dihitung sekali, replay pesan tidak menggandakan konsumsi atau aktivitas, dan FE tetap dapat memuat overview serta grafik 24/168 jam selama migrasi.

## 2. Desain Prisma dan migrasi aditif

Pertahankan `Building`, `BuildingPhoto`, `User`, `AuthAuditLog`, `ControllerNode`, `Device`, `Schedule`, `ActivityLog`, serta relasi dan kunci P1 termasuk unik `(nodeId, channel)`. Pertahankan `HourlyEnergyLog` untuk histori. Gunakan ID String cuid seperti P1, waktu DateTime UTC, angka pengukuran Float, dan `?` untuk nilai nullable. Tambahkan relasi balik Prisma pada induk. Nama dan satuan metrik mengikuti §3.

| Model | Field dan batasan target |
| --- | --- |
| ControllerNode | Tambah `powerMeter PowerMeter?`. Node P1 boleh tanpa meter. Provisioning P2 menetapkan `totalPorts=16`. |
| Device | Tambah `learnedWatt Float?`, `wattSource WattSource @default(OFF)`, `wattAt DateTime?`. Enum `WattSource` berisi `OFF`, `MEASURED`, `ESTIMATED`. Pertahankan `currentWatt` numerik dan `ratedWatt`. |
| PowerMeter | `id`, `nodeId String @unique` FK ke ControllerNode (1:1), `activeFrom DateTime`, `baselineW Float @default(0)`, tujuh metrik nullable terakhir, `observedAt?`, `receivedAt?`, `lastValidEnergyWh?`, `lastValidEnergyAt?`. Simpan posisi terakhir setiap stream untuk deduplikasi (§3). |
| MeterReading | `id`, `meterId` FK, `observedAt`, `receivedAt`, `slotStart`, tujuh metrik nullable, `quality` (OK, PARTIAL, ERROR). Unik `(meterId, slotStart)`, indeks `(meterId, observedAt)`. |
| MeterEnergyBucket | `id`, `meterId` FK, `recordedHour`, `energyWh?` (delta), `avgWatt?`, `avgCurrentA?`, akumulator `wattSeconds`, `ampSeconds`, durasi tercakup `powerSec`, `currentSec`, `energySec` mulai dari 0, `hasGap Boolean`. Unik `(meterId, recordedHour)`. |
| MeterAlarm | `id`, `meterId` FK, `type=OVER_POWER`, `openedAt`, `closedAt?`, `powerW?` saat dibuka. Indeks `(meterId, openedAt)`, indeks unik parsial PostgreSQL pada `(meterId,type)` saat `closedAt IS NULL` melalui SQL migrasi. |
| RelayCommand (pendukung) | `correlationId String` PK, `deviceId` FK, `desiredState DeviceState`, `source TriggerSource`, `scheduleId?`, `issuedAt`, `expiresAt`, `resolvedAt?`, `status` sesuai §4.3. Indeks `(deviceId, status)`. |

**Urutan transisi**

1. Tambah tabel dan kolom tanpa drop. Isi sumber perangkat OFF dengan OFF dan perangkat ON tanpa bukti pengukuran dengan ESTIMATED. Biarkan learnedWatt dan wattAt kosong sampai ada data yang sah. Bandingkan jumlah baris serta total Wh per gedung sebelum dan sesudah migrasi.
2. Tetapkan `activeFrom` tiap node pada awal jam gedung setelah uji FW. Sebelum batas itu gunakan jalur P1 `channels:[{ch,watt}]` dan HourlyEnergyLog. Mulai batas tersebut hanya meter yang menulis energi node. Tolak format yang tidak sesuai mode. Sampel pertama menetapkan acuan counter.
3. Untuk setiap pasangan node dan jam, ambil **satu** sumber sesuai batas tadi. Jumlahkan log lama per perangkat dalam node, tandai asal P1 karena perhitungan lama mengasumsikan interval 60 detik. Jangan rekonstruksi counter dari log tersebut atau mengisi celah P2 dengan P1. Pertahankan log saat rollback, hentikan penulis P2 dan catat rentang aktivasi sebelum mengaktifkan kembali penulis lama. Simpan riwayat rentang bila terjadi beberapa perpindahan mode.

## 3. Kontrak MQTT BE ↔ FW

Gunakan basis `gardavolt/{buildingCode}/{hardwareUid}` dari `src/utils/mqttTopics.ts`. Semua suffix berikut memakai QoS 1. Cocokkan pasangan gedung dan hardware di DB. Untuk relay, `n` adalah bilangan desimal 1–16 tanpa nol awal, sesuai port dan pemetaan Device. Abaikan kanal tak terdaftar dengan diagnostic log. Kanal tanpa pemetaan harus OFF sebelum kalibrasi.

| Suffix | Arah | Retain | Pemicu |
| --- | --- | --- | --- |
| `/ch{n}/command` | BE → FW | false | Target absolut per kanal |
| `/ch{n}/state` | FW → BE | false | Hasil aktual, perubahan fisik atau sinkronisasi |
| `/status` | FW/broker → BE | true | Koneksi, heartbeat, disconnect dan LWT |
| `/telemetry` | FW → BE | false | Satu sampel seluruh jalur setiap 1 detik |

### 3.1 Perintah dan laporan

Contoh `gardavolt/GD01/ESP01/ch7/command`. FW menerapkan target sekali, menolak perintah kedaluwarsa, dan mengembalikan hasil aktual pada kanal yang sama.

```json
{"state":"ON","correlationId":"338d52b4-8d02-42fe-bfe0-005253aa9b96","timestamp":"2026-12-20T01:00:00.000Z","expiresAt":"2026-12-20T01:00:05.000Z"}
```

Contoh `/ch7/state` dalam urutan waktu. Setiap baris adalah satu pesan JSON terpisah.

```jsonl
{"bootId":41,"seq":1,"timestamp":"2026-12-20T00:59:50.000Z","state":"OFF","source":"BOOT_SYNC","correlationId":null}
{"bootId":41,"seq":2,"timestamp":"2026-12-20T01:00:00.200Z","state":"ON","source":"COMMAND_ACK","correlationId":"338d52b4-8d02-42fe-bfe0-005253aa9b96"}
{"bootId":41,"seq":3,"timestamp":"2026-12-20T01:00:08.000Z","state":"OFF","source":"PHYSICAL_SWITCH","correlationId":null}
{"bootId":41,"seq":4,"timestamp":"2026-12-20T01:00:15.000Z","state":"OFF","source":"RECONNECT_SYNC","correlationId":null}
```

Saat boot atau tersambung kembali, kirim status dahulu lalu snapshot tiap kanal sebelum telemetri. Sinkronisasi tidak menghasilkan ACK, log aksi pengguna, atau publish balik. Bersihkan retained state P1 saat perpindahan. Perubahan saklar dikirim setelah debounce. Hanya COMMAND_ACK boleh dan wajib membawa UUID persis dari command.

### 3.2 Status dan ketersediaan

Heartbeat `/status` saat terhubung dan setiap 15 detik. `ip` dan `rssi` opsional, masing-masing alamat IP valid dan integer dBm.

```json
{"online":true,"channels":16,"ip":"192.168.1.12","rssi":-61,"bootId":41,"seq":5,"timestamp":"2026-12-20T01:00:15.000Z"}
```

Daftarkan LWT berikut sebelum koneksi. Kirim payload sama saat disconnect normal.

```json
{"online":false}
```

- LWT langsung membuat node offline. Duplikat offline tidak mengubah lastSeenAt. Hanya heartbeat baru yang valid memulihkan online. Simpan waktu penerimaan server sebagai lastSeenAt. Abaikan heartbeat retained yang sudah kedaluwarsa.
- Watchdog setiap 5 detik dan saat startup menandai offline bila umur heartbeat ≥45 detik, dengan update bersyarat agar heartbeat baru tidak tertimpa. Emit `node:status` sekali per transisi. Jangan mematikan state relay di DB saat koneksi putus.
- Validasi kapasitas bersama jalur PATCH node. Jika `channels` lebih kecil dari kanal tertinggi terpakai atau berbeda dari kapasitas P2, pertahankan totalPorts dan catat konflik. Heartbeat yang selebihnya valid tetap diproses. Baca kanal tertinggi dan ubah kapasitas dalam transaksi yang diserialkan dengan registrasi perangkat. P1 tetap mendukung 1–32 port.

### 3.3 Telemetri meter tunggal

Contoh `/telemetry` normal dan gagal baca penuh. FW mengonversi kWh ke Wh sekali jika diperlukan. `powerW` berarti active power dan `energyWh` di sini adalah counter kumulatif.

```jsonl
{"bootId":41,"seq":21,"timestamp":"2026-12-20T01:00:04.000Z","voltageV":220,"currentA":0.5,"powerW":99,"energyWh":12450,"frequencyHz":50,"powerFactor":0.9,"overPowerAlarm":false}
{"bootId":41,"seq":22,"timestamp":"2026-12-20T01:00:05.000Z","voltageV":null,"currentA":null,"powerW":null,"energyWh":null,"frequencyHz":null,"powerFactor":null,"overPowerAlarm":null}
```

- Terapkan schema Zod ketat per topik dan mode. Tolak JSON rusak, key asing, field wajib hilang, string angka, NaN/Infinity, nilai negatif pengukuran, PF di luar [0,1], serta state selain `ON` atau `OFF`. Gunakan V, A, W, Wh, Hz dan PF tanpa satuan. Alarm boolean. Ketujuh key metrik wajib hadir, masing-masing boleh null. Nol adalah hasil ukur valid.
- Kualitas OK jika lengkap, PARTIAL jika sebagian null, ERROR jika semua null. FW mengirim null untuk metrik yang gagal. BE memperbarui snapshot termasuk null, mempertahankan acuan counter valid terpisah dan tidak menyimpulkan alarm selesai dari null.
- Gunakan timestamp ISO 8601 UTC dari jam tersinkron. `bootId` integer positif persisten naik tiap boot, `seq` integer positif naik per topik selama boot termasuk reconnect. Simpan cursor `(bootId,seq)` per node dan suffix di `PowerMeter.streamCursors Json`. Kunci row meter dan commit cursor bersama efek bisnis. Tolak boot lama, urutan sama/lebih kecil dan waktu mundur per stream. Heartbeat membuka boot baru. LWT dikecualikan dari cursor.
- FW menyimpan hasil per correlationId sampai kedaluwarsa. Jika QoS 1 mengulang command, kirim ACK asli tanpa menggerakkan relay lagi. Di BE replay tidak menulis histori, memperpanjang heartbeat, memicu alarm atau emit ulang. Catat penolakan menurut topik dan alasan.

## 4. Modul layanan dan aturan bisnis

Handler MQTT menangani parsing dan routing. Controller HTTP menangani akses dan DTO. Cron hanya memilih jadwal jatuh tempo. Gunakan satu implementasi aturan berikut untuk semua pemanggil, lalu emit setelah commit.

### 4.1 meterIngestion

1. Validasi §3, serialkan per node dan baca snapshot sebelumnya. Perbarui PowerMeter untuk setiap sampel, panggil powerAllocator, lalu upsert MeterReading terakhir per slot UTC 10 detik. Simpan slot 48 jam. Downsampling hanya berlaku pada histori pendek.
2. Hitung `ΔWh = counterBaru − counterValidSebelumnya`. Sampel pertama hanya menjadi acuan. Selisih nol sah. Jika negatif, tandai reset, mulai acuan baru dan kosongkan kontribusi interval itu. Null tidak menggeser acuan. Untuk jeda antarcounter valid >30 detik tandai gap dan mulai acuan baru tanpa mengarang distribusi energi.
3. Bagi interval valid pada batas jam gedung. Alokasikan ΔWh menurut proporsi durasi tiap potongan, tanpa pembulatan antara. Untuk W dan A, integrasikan masing-masing pasangan sampel berurutan yang valid dengan metode trapesium, interpolasi di batas jam dan abaikan jeda >30 detik. Bagi akumulator dengan detik valid masing-masing. Tanpa cakupan, nilai metrik null. Hitung memakai semua sampel sebelum downsampling.
4. `overPowerAlarm=true` membuka satu alarm jika belum aktif. False menutup alarm terbuka. Null dan offline mempertahankan status terakhir dengan penanda data usang. Proses transisi walau terjadi di slot histori sama.

### 4.2 powerAllocator

Gunakan state aktual yang telah tersinkron dan sampel segar setelah transisi terbaru. Tentukan `P = max(0, powerW − baselineW)`. Baseline adalah beban tetap jalur saat semua relay OFF, awalnya 0 W. Perbarui dari median sampel valid selama 3 detik semua OFF stabil. Baseline hanya memengaruhi alokasi perangkat.

| Jumlah ON | Aturan |
| --- | --- |
| 0 | Semua perangkat `currentWatt=0`, `wattSource=OFF`. |
| 1 | Perangkat ON mendapat P dengan sumber MEASURED. |
| ≥2 | Untuk setiap perangkat ON, pilih bobot positif learnedWatt, lalu ratedWatt, lalu 0. Alokasikan `P × bobot / jumlahBobot` dengan sumber ESTIMATED. Jika semua bobot nol gunakan `P / jumlahON`. |

Perangkat OFF selalu 0 dan OFF. Untuk ON tanpa sampel sah, tandai `wattAvailable=false`, pertahankan angka lama untuk kompatibilitas dan jangan belajar. Jika belum pernah dialokasikan gunakan ESTIMATED sementara. Batalkan validitas alokasi lama saat komposisi relay berubah. Saat ada beban ON dan data valid, jumlah alokasi sama dengan P sebelum pembulatan.

**Kalibrasi** — Ambil daya segar sebelum satu transisi dari semua OFF ke satu ON. Tunggu 3 detik tanpa perubahan relay lain. Hitung ΔP dari median tiga sampel valid setelah stabil dikurangi daya sebelum transisi. Simpan ΔP positif sebagai learnedWatt jika rentang ketiga sampel ≤5% dari median dan hasil konsisten dengan P dalam toleransi yang sama. Batalkan kandidat saat sinkronisasi, perubahan relay, alarm aktif, data hilang atau usang. Jangan ubah ratedWatt.

### 4.3 relayCommand

- Jalur dashboard, bulk REST P1 dan `src/modules/schedules/schedule.cron.ts` memanggil layanan yang sama. Tolak node offline dengan 409 CONTROLLER_OFFLINE. Simpan target PENDING sebelum publish, satu per kanal sekaligus. Status PUBLISHED berarti broker menerima pesan. Hindari menimpa hasil ACK cepat saat callback broker datang terlambat.
- `Device.state` adalah laporan aktual. Hanya ACK yang cocok dengan node, kanal, correlationId, target dan tenggat menyelesaikan command sebagai ACKED. Saat transisi aktual, perbarui lastToggledAt dan tulis satu ActivityLog dengan sumber DASHBOARD atau SCHEDULE dari command. ACK dengan hasil berbeda menandai FAILED dan merekonsiliasi hasil aktual. Abaikan ACK lama atau tidak dikenal, tunggu sinkronisasi untuk rekonsiliasi.
- PHYSICAL_SWITCH lebih baru membatalkan pending sebagai SUPERSEDED dan mencatat transisi aktual sekali. BOOT_SYNC/RECONNECT_SYNC memulihkan state dan membatalkan pending lama tanpa memalsukan waktu toggle. Gunakan `source=SYSTEM_FAILSAFE` untuk event sinkronisasi P1 dengan `reportSource` aktual sebagai tambahan.
- Publish gagal termasuk hasil `commandPublished=false` menjadi FAILED. Setelah 5 detik tanpa ACK tandai TIMED_OUT, termasuk pending tertinggal saat restart. Keduanya tidak memutasi state berdasarkan target. Pertahankan klaim jadwal per menit lokal untuk mencegah eksekusi ganda. Pindahkan emit `schedule:triggered` dari cron ke penyelesaian ACKED satu kali. Untuk FW P1 tanpa korelasi, batasi fallback emit pada publish sukses dan tandai konfirmasi belum tersedia.

### 4.4 buildingOverview

Gunakan satu fungsi agregasi bagi REST dan Socket.IO. `summary.totalCurrentWatts = Σ PowerMeter.powerW` untuk node online dengan sampel powerW non-null berumur ≤10 detik berdasarkan waktu observasi. Sertakan baseline. Jangan tambahkan alokasi perangkat. Jika tidak ada meter valid, gunakan 0 untuk field numerik lama dan `powerAvailable=false`. Jika hanya sebagian tersedia, tandai `partial=true` dan sertakan jumlah meter valid/total. Node P1 tanpa meter tidak berkontribusi pada total P2. Hitung ulang saat data menjadi usang atau node offline.

## 5. Kontrak REST dan Socket.IO

Pertahankan prefix `/api/v1`, envelope sukses `{ success: true, data }`, autentikasi bearer, peran, pembatasan gedung dan respons error P1. Pertahankan nama dan tipe field lama kecuali null untuk metrik summary yang tidak tersedia. Dokumentasikan DTO, contoh dan nullable di Swagger `/api/docs` dan `/api/docs.json`.

### 5.1 REST

| Rute relatif | Kontrak target |
| --- | --- |
| GET /buildings/:buildingId/overview | Pertahankan grup floors dan devices. Tambahkan ringkasan ketersediaan §4.4 dan snapshot meter per node. |
| GET /nodes, PATCH atau PUT /nodes/:id | Tambahkan meterId nullable, waktu sampel dan status kesegaran pada data node. Gunakan guard kapasitas §3.2. |
| GET /devices | Tambahkan learnedWatt, wattSource, wattAt dan wattAvailable. Field hasil perhitungan bersifat read-only. |
| POST atau PATCH /devices/:id/toggle | Body `{"state":"ON"}`. Pertahankan id, state (target permintaan), commandPublished dan commandError bila gagal. Tambahkan correlationId, commandStatus dan reportedState. FE dapat merekonsiliasi target lewat device:updated. |
| POST /devices/bulk-toggle | Tetap array hasil per perangkat, satu command per kanal. |
| GET /telemetry/logs | Tetap ActivityLog, tambahkan floor di samping floorNumber pada perangkat. |
| GET /telemetry/summary?buildingId=B&hours=24 | Array per jam sesuai §5.2. Pertahankan rentang 1–720, wajib uji 24 dan 168. |
| GET /telemetry/history?buildingId=B&range=15m&nodeId=N | **Baru**. Range wajib `15m` atau `1h`. Filter node opsional dan harus milik gedung tersebut. |

Histori mengembalikan array slot 10 detik mulai dari slot sekarang dikurangi 89 atau 359 slot, urut naik. Ambil MeterReading per slot, jumlahkan daya dan arus yang tersedia lintas node jika tanpa filter. Jangan mengisi celah dari sampel sebelumnya. Contoh satu titik dalam respons berikut.

```json
{"success":true,"data":[{"recordedAt":"2026-12-20T01:00:00Z","powerW":99,"currentA":0.5,"partial":false}]}
```

### 5.2 Summary per jam

Buat tepat `hours` bucket berurutan termasuk jam berjalan. Gunakan `Building.timezone` IANA (default Asia/Jakarta) untuk batas jam lokal, rentang setengah terbuka [awal, akhir), dan kirim `recordedHour` sebagai instant UTC ISO 8601. Hitung mundur dari awal jam berjalan, bukan dari menit permintaan. Bedakan jam berulang saat DST berdasarkan offset. P1 sudah dibulatkan per jam UTC, sehingga untuk zona dengan offset pecahan jam tandai pemetaan historis menurut awal bucket sebagai perkiraan.

Jumlahkan delta Wh valid dari sumber terpilih §2 dan hitung `kWh = energyWh / 1000`. Jumlahkan rata-rata daya per meter (atau per perangkat P1) untuk memperoleh `avgWatt` gabungan. Gunakan aturan serupa untuk avgCurrentA jika tersedia. Nilai tanpa cakupan adalah null secara independen per metrik. Pertahankan angka 0. Tandai partial untuk cakupan kurang, termasuk jam berjalan. Contoh tiga bucket untuk `hours=3` pada pukul 10.15 WIB.

```json
{"success":true,"data":[
  {"recordedHour":"2026-12-20T01:00:00Z","energyWh":150,"kWh":0.15,"avgWatt":150,"avgCurrentA":0.75,"partial":false},
  {"recordedHour":"2026-12-20T02:00:00Z","energyWh":0,"kWh":0,"avgWatt":0,"avgCurrentA":0,"partial":false},
  {"recordedHour":"2026-12-20T03:00:00Z","energyWh":null,"kWh":null,"avgWatt":null,"avgCurrentA":null,"partial":true}
]}
```

### 5.3 Socket.IO

Pertahankan autentikasi serta room gedung dan SUPER_ADMIN di `src/realtime/socket.ts`. Selama transisi, emit `meter:updated` sekali per sampel diterima dan `telemetry:updated` per perangkat terdampak dengan total gedung yang sama setelah seluruh alokasi selesai. Emit `device:updated` saat laporan mengubah state atau saat rekonsiliasi. Contoh berurutan untuk ketiga nama event tersebut, dengan baseline 4 W.

```jsonl
{"buildingId":"B","nodeId":"N","meterId":"M","floor":"Floor 1","floorNumber":1,"observedAt":"2026-12-20T01:00:04Z","voltageV":220,"currentA":0.5,"powerW":99,"energyWh":12450,"frequencyHz":50,"powerFactor":0.9,"overPowerAlarm":false,"quality":"OK","totalBuildingWatt":99}
{"buildingId":"B","floorNumber":1,"floor":"Floor 1","deviceId":"D","nodeId":"N","meterId":"M","currentWatt":95,"totalBuildingWatt":99,"wattSource":"MEASURED","wattAvailable":true,"observedAt":"2026-12-20T01:00:04Z"}
{"buildingId":"B","floorNumber":1,"floor":"Floor 1","deviceId":"D","nodeId":"N","state":"ON","currentWatt":0,"lastToggledAt":"2026-12-20T01:00:00.200Z","source":"DASHBOARD","reportSource":"COMMAND_ACK","correlationId":"338d52b4-8d02-42fe-bfe0-005253aa9b96","wattSource":"ESTIMATED","learnedWatt":null,"wattAvailable":false}
```

Pada event meter, energyWh adalah counter seperti MQTT. Saat meter usang, kirim pembaruan ketersediaan dengan `stale=true` dan total terbaru, tanpa membuat sampel histori. Pertahankan `node:status` dengan tambahan alias id untuk nodeId dan floor untuk label lantai, `schedule:triggered` dengan correlationId tambahan sesuai §4.3, serta `building:updated` tanpa perubahan. Hentikan dual-emit hanya setelah konfirmasi migrasi FE.

## 6. Bug audit P1 dan uji penerimaan

| Kasus uji | Hasil yang wajib |
| --- | --- |
| Kanal 12 terpakai, status melaporkan 4 dari 16 port | totalPorts tetap 16, konflik tercatat, kanal 12 tetap dapat diakses. |
| Dua jalur stabil 100 dan 50 W selama satu jam, counter naik 100 dan 50 Wh | avgWatt 150, energyWh 150, kWh 0.15. Hasil sama untuk dua log P1 setara. |
| Permintaan 24/168 jam di tengah jam lokal, termasuk pergantian tanggal | Tepat 24/168 titik, tertua dahulu. Jam kosong null, jam terukur nol tetap 0. Uji Jakarta dan zona offset pecahan. |
| Counter 500 → 502 Wh dari 08.59.55 ke 09.00.05, replay, lalu reset ke 1 | Tambah 1 Wh di tiap jam sekali. Reset tidak menambah energi. |
| Jalur 104 W, baseline 4 W, nol/satu/dua ON | Alokasi 0, lalu 100, lalu 75/25 untuk bobot 3:1 atau 50/50 jika semua nol. Overview tetap 104 W selama segar. |
| Saklar kedua berubah saat settling, alarm true → true → null → false | learnedWatt tidak berubah. Tepat satu alarm dibuka dan ditutup. |
| Broker gagal, ACK terlambat, ACK ganda, saklar fisik mendahului ACK | Tidak ada sukses jadwal palsu, log ganda atau pembalikan state fisik. ACK sah untuk jadwal sukses memicu satu event. |
| Heartbeat terhenti tanpa LWT atau meter gagal baca sementara heartbeat aktif | Watchdog menandai node offline dalam 45–50 detik pada kasus pertama. Kasus kedua mempertahankan node online dan mengecualikan daya yang tidak tersedia. |
| Reload FE, migrasi campuran dan akses lintas gedung | Histori 90/360 titik, tanpa hitung ganda saat cutover. Klien gedung lain tidak menerima data REST maupun event. |

## 7. Keputusan terbuka dan roadmap

| Keputusan sebelum penguncian | Usulan awal dan verifikasi |
| --- | --- |
| Ritme FW dan batas waktu | BE/FW menguji sampel 1 detik, heartbeat 15 detik, timeout 45 detik, kesegaran 10 detik, gap 30 detik dan ACK 5 detik pada jaringan uji. Sepakati sinkronisasi jam dan pemulihan bootId setelah factory reset. |
| Kalibrasi dan kapasitas DB | Uji settling 2–3 detik (awal 3), toleransi 5% pada beban nyata dan baseline tanpa beban. Ukur volume slot 10 detik dengan retensi 48 jam. |
| Transisi FE dan riwayat | Sepakati tanggal cutover tiap node, tampilan total parsial untuk gedung campuran, kebijakan histori jika perangkat dihapus dan kriteria penghentian dual-emit. |

| Tahap | Keluaran dan syarat lanjut |
| --- | --- |
| 1. Schema dan migrasi | Uji migrasi aditif pada salinan P1, indeks, backfill, rekonsiliasi histori dan simulasi rollback. |
| 2. Service modular dan unit test | Implementasikan empat modul §4 serta helper bersama untuk waktu, kapasitas dan DTO. Jalankan matriks §6 dengan jam simulasi. |
| 3. MQTT dan Socket.IO | Hubungkan parser, validasi, watchdog dan cron. Uji broker QoS 1, reconnect, replay setelah restart, 16 kanal, lima event lama dan event meter. |
| 4. REST dan Swagger | Publikasikan schema OpenAPI dan contoh §5. Uji kontrak FE redesign, isolasi akses dan grafik seluruh rentang. |
| 5. Siap kunci kontrak FW | BE/FW menjalankan contoh §3 sebagai fixture dua arah pada ESP32 dan PZEM. Catat hasil uji, keputusan akhir, versi kontrak serta persetujuan BE/FE/FW sebelum rollout per node. |
