// Terjemahan bahasa Inggris. Kunci = teks Indonesia persis seperti di kode (termasuk tanda {nama}).
// Tes i18n memeriksa setiap t('…') di kode punya terjemahan di sini.

export const en: Record<string, string> = {
  // Menu & kerangka
  Beranda: 'Home',
  Inbox: 'Inbox',
  Kontak: 'Contacts',
  Pesanan: 'Orders',
  Analitik: 'Analytics',
  Produk: 'Products',
  Persona: 'Persona',
  'Info toko': 'Store info',
  'Info toko & FAQ': 'Store info & FAQ',
  'Balasan cepat': 'Quick replies',
  Notifikasi: 'Notifications',
  'Model AI': 'AI model',
  WhatsApp: 'WhatsApp',
  Backup: 'Backup',
  'Backup & pulihkan': 'Backup & restore',
  Lainnya: 'More',
  'Menu utama': 'Main menu',
  Keluar: 'Sign out',
  'Masuk sebagai {nama}': 'Signed in as {nama}',
  Bahasa: 'Language',

  // Umum
  Simpan: 'Save',
  Lanjut: 'Next',
  Kembali: 'Back',
  'Muat ulang': 'Reload',
  'Halaman gagal dimuat. Periksa koneksi, lalu muat ulang.':
    'The page failed to load. Check your connection, then reload.',
  'Memeriksa server…': 'Checking server…',
  'Server tidak terhubung': 'Server not connected',
  'Server aktif · v{versi}': 'Server online · v{versi}',
  'Terjadi kesalahan': 'Something went wrong',
  'Tidak bisa terhubung ke server': 'Cannot connect to the server',
  'Gagal (HTTP {status})': 'Failed (HTTP {status})',

  // Masuk
  Masuk: 'Sign in',
  'Kata sandi': 'Password',
  'Panel {nama}': '{nama} panel',

  // Wizard
  'Selamat datang': 'Welcome',
  'Akun pemilik': 'Owner account',
  'Info bisnis': 'Business info',
  Selesai: 'Done',
  'Pengaturan awal': 'Initial setup',
  Langkah: 'Steps',
  Mulai: 'Start',
  'Siapkan CS AI untuk WhatsApp usaha Anda dalam beberapa langkah.':
    'Set up an AI customer service for your WhatsApp business in a few steps.',
  'Akun ini dipakai untuk masuk ke panel HaiChat.': 'This account is used to sign in to the HaiChat panel.',
  'AI hanya menjawab dari data yang Anda isi di sini dan di daftar produk.':
    'The AI only answers from the data you enter here and in the product list.',
  'HaiChat memakai model AI pilihan Anda, cukup dengan URL API dan key.':
    'HaiChat uses the AI model of your choice: just an API URL and key.',
  'Pahami risiko koneksi WhatsApp sebelum melanjutkan.':
    'Understand the risks of the WhatsApp connection before continuing.',
  'Pengaturan awal selesai.': 'Initial setup is complete.',
  'Pengaturan awal selesai': 'Initial setup complete',
  '1. Buat akun pemilik untuk masuk ke panel.': '1. Create the owner account to sign in to the panel.',
  '2. Isi info dasar usaha Anda.': '2. Fill in basic information about your business.',
  '3. Kenali cara kerja model AI dan risiko WhatsApp.': '3. Learn how the AI model works and the WhatsApp risks.',
  'Anda bisa memakai OpenAI, Gemini, OpenRouter, Groq, DeepSeek, model lokal (Ollama), dan penyedia lain yang kompatibel. Biaya pemakaian ditagih penyedia ke akun Anda.':
    'You can use OpenAI, Gemini, OpenRouter, Groq, DeepSeek, local models (Ollama), and other compatible providers. Usage is billed by the provider to your account.',
  'Koneksi model AI diatur di menu Model AI setelah pengaturan awal.':
    'The AI model connection is set up in the AI model menu after the initial setup.',
  'Sesi Anda berakhir. Masuk lagi untuk melanjutkan.': 'Your session has ended. Sign in again to continue.',
  'Akun pemilik dibuat': 'Owner account created',
  'Kode setup': 'Setup code',
  'Ada di log server, misalnya lewat perintah: docker logs haichat':
    'Shown in the server log, for example with: docker logs haichat',
  Nama: 'Name',
  'Nama Anda': 'Your name',
  'Minimal 12 karakter': 'At least 12 characters',
  'Buat akun': 'Create account',
  'Akun pemilik sudah dibuat. Masuk untuk melanjutkan pengaturan.':
    'The owner account already exists. Sign in to continue the setup.',
  'Anda masuk sebagai {nama} ({email}).': 'You are signed in as {nama} ({email}).',
  'Info bisnis disimpan': 'Business info saved',
  'Nama usaha': 'Business name',
  'Contoh: Toko Sinar Contoh': 'Example: Sinar Example Store',
  'Jenis usaha': 'Business type',
  'Contoh: toko pakaian anak': "Example: children's clothing store",
  'Membantu AI memahami konteks usaha Anda.': 'Helps the AI understand your business.',
  'Zona waktu': 'Time zone',
  'Berikutnya: isi daftar produk dan atur persona AI.': 'Next: fill in the product list and set up the AI persona.',
  'Setelah itu hubungkan model AI dan tautkan nomor WhatsApp.': 'Then connect an AI model and link a WhatsApp number.',
  'Buka panel': 'Open panel',
  'HaiChat terhubung ke WhatsApp lewat library tidak resmi. Nomor Anda bisa diblokir WhatsApp kapan saja.':
    'HaiChat connects to WhatsApp through an unofficial library. WhatsApp may block your number at any time.',
  'Gunakan nomor khusus, bukan nomor utama usaha.': 'Use a dedicated number, not your main business number.',
  'HaiChat hanya membalas chat masuk, tidak mengirim pesan massal.':
    'HaiChat only replies to incoming chats and never sends bulk messages.',
  'Saya paham risikonya': 'I understand the risks',
  'Nomor WhatsApp ditautkan lewat kode QR setelah pengaturan awal.':
    'The WhatsApp number is linked with a QR code after the initial setup.',

  // Pesan dari server & validasi (diteruskan apa adanya ke tampilan)
  'Email atau kata sandi salah': 'Incorrect email or password',
  'Akun pemilik sudah dibuat. Silakan masuk.': 'The owner account already exists. Please sign in.',
  'Kode setup salah. Lihat log server.': 'Wrong setup code. Check the server log.',
  'Isi info bisnis terlebih dahulu': 'Fill in the business info first',
  'Setujui pernyataan risiko WhatsApp terlebih dahulu': 'Accept the WhatsApp risk statement first',
  'Silakan masuk terlebih dahulu': 'Please sign in first',
  'Peran Anda hanya boleh melihat data ini': 'Your role can only view this data',
  'Hanya pemilik yang boleh mengubah ini': 'Only the owner can change this',
  'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.': 'Too many attempts. Wait a moment and try again.',
  'Permintaan tidak valid': 'Invalid request',
  'Terjadi kesalahan di server': 'Server error',
  'Format email tidak valid': 'Invalid email format',
  'Kata sandi wajib diisi': 'Password is required',
  'Kode setup berformat XXXX-XXXX (lihat log server)': 'The setup code looks like XXXX-XXXX (see the server log)',
  'Nama wajib diisi': 'Name is required',
  'Nama usaha wajib diisi': 'Business name is required',
  'Zona waktu tidak dikenal': 'Unknown time zone',
  'Centang tanda paham risiko untuk melanjutkan': 'Tick the box to confirm you understand the risks',
};
