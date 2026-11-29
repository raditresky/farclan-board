# Farclan - Pixel Worlds Clan Leaderboard

Website leaderboard clan Pixel Worlds dengan tampilan mobile-friendly (layar HP), sistem kalkulasi spin otomatis, sistem evaluasi mingguan (warning kick), dan panel admin lengkap.

## Fitur Utama

1. **Mobile-First Interface (Layar HP)**
   - Desain responsif menyerupai kartu profil game Pixel Worlds.
   - Peringkat visual: Top 1 (Gold), Top 2 (Silver), Top 3 (Bronze).
   - Indikator bar progress EXP menuju spin berikutnya.
   - Warna khusus untuk masing-masing rank: Rookie, Member, Veteran, Elder, Co Leader, dan Leader.

2. **Sistem Perhitungan Spin Otomatis**
   - **Rookie & Member**: Tiap kelipatan **200.000 EXP** mendapatkan **1x Spin**.
   - **Veteran, Elder, Co Leader, & Leader**: Tiap kelipatan **150.000 EXP** mendapatkan **1x Spin**.
   - **Promosi ke Veteran**: Saat status berubah dari Member/Rookie menjadi Veteran, member langsung mendapatkan **+1 Bonus Spin**, dan nilai progress perhitungan spin berikutnya direset ke **0** (total EXP di leaderboard tetap utuh).

3. **Leaderboard Mingguan & Warning Kick**
   - Tab khusus **Weekly Audit** untuk memantau performa anggota setiap minggu.
   - **Indikator Warning Kick**: Muncul otomatis jika member menyetor **kurang dari 7.000 Gems** atau mendapatkan **0 EXP** selama seminggu.
   - Fitur **Reset Week** untuk admin: mengarsipkan riwayat performa mingguan dan mereset nilai mingguan ke 0 untuk minggu berikutnya.

4. **Panel Admin & Manajemen Anggota**
   - Autentikasi sesi aman (login & logout).
   - Tambah member baru dengan rank, total EXP, total Gems, dan jumlah spin awal.
   - Edit data member: ubah rank, ubah nama, override nilai total langsung, atau gunakan fitur **Tambah Cepat (+EXP / +Gems)** yang otomatis memperbarui progress spin dan akumulasi mingguan.
   - Hapus member dari clan dengan konfirmasi keamanan.

---

## Struktur Folder & File

```text
Farclan/
├── data/                    # Direktori database persisten
│   ├── members.db           # Data anggota clan (EXP, Gems, Spin, Progress)
│   ├── admins.db            # Akun admin terenkripsi (bcrypt)
│   └── history.db           # Arsip rekap mingguan
├── public/                  # Asset frontend mobile web
│   ├── index.html           # Struktur semantik antarmuka mobile
│   ├── style.css            # Styling mobile-first & tema game PW
│   └── app.js               # Logika interaktif frontend & modal
├── server.js                # Server Express & REST API
├── database.js              # Inisialisasi NeDB & konfigurasi rank
├── clanLogic.js             # Logika perhitungan Spin & promosi Veteran
├── DESIGN.md                # Dokumentasi prinsip desain & antislop
├── package.json             # Dependensi proyek
└── README.md                # Dokumentasi penggunaan
```

---

## Cara Menjalankan Aplikasi

1. Buka terminal di folder project:
   ```bash
   cd c:\Users\Resky\Documents\Farclan
   ```
2. Jalankan server:
   ```bash
   npm start
   ```
   Atau langsung dengan node:
   ```bash
   node server.js
   ```
3. Buka browser melalui HP atau browser desktop (mode inspect mobile view):
   ```text
   http://localhost:3000
   ```

### Kredensial Default Admin
- **Username:** `admin`
- **Password:** `farclan123`
*(Password dapat diubah melalui endpoint API atau diganti langsung)*
