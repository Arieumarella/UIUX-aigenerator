import type { Platform, TargetStack } from '../../../shared/types';

export interface StarterTemplate {
  id: string;
  name: string;
  tagline: string;
  platform: Platform;
  stack: TargetStack;
  stylePreset: string;
  primaryColor: string;
  prdMarkdown: string;
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'saas-analytics',
    name: 'SaaS Analytics Dashboard',
    tagline: 'Dashboard B2B multi-layar dengan KPI cards, tabel transaksi, analitik, dan pengaturan tim.',
    platform: 'web',
    stack: 'react',
    stylePreset: 'clean-saas',
    primaryColor: '#4f46e5',
    prdMarkdown: `# SaaS Analytics Dashboard

## Overview & Problem
Platform analitik bisnis B2B untuk memantau pendapatan berulang (MRR), retensi pengguna, aktivitas tim, dan tagihan langganan dalam satu dashboard yang bersih dan cepat dipindai.

## Target Users
- Founder & Head of Product memantau KPI mingguan
- Finance & Operations mengelola invoice dan paket langganan

## Key Screens
1. **Overview Dashboard** (\`overview\`): 4 KPI cards (MRR, Active Users, Churn Rate, Net Revenue), grafik ringkasan pertumbuhan, daftar aktivitas terbaru, dan quick filters.
2. **Customers & Directory** (\`customers\`): Tabel pelanggan lengkap dengan search, filter status (Active, Trial, Past Due), detail paket, dan action drawer.
3. **Analytics & Reports** (\`analytics\`): Breakdown funnel konversi, cohort retensi, dan ekspor laporan CSV.
4. **Billing & Plans** (\`billing\`): Paket saat ini, riwayat invoice, metode pembayaran, dan upgrade tier.
5. **Team & Settings** (\`settings\`): Manajemen anggota tim, role access, dan API keys.

## Design Direction
- Gaya Clean SaaS dengan whitespace lega, satu warna aksen indigo (\`#4f46e5\`), tipografi tegas dengan \`tabular-nums\`, sidebar navigasi kiri konsisten dan top search bar.`,
  },
  {
    id: 'ai-landing',
    name: 'Landing Page Produk AI',
    tagline: 'Halaman marketing modern dengan hero, showcase fitur, tabel harga transparan, dan halaman demo.',
    platform: 'responsive',
    stack: 'html',
    stylePreset: 'glassmorphism',
    primaryColor: '#0ea5e9',
    prdMarkdown: `# Landing Page Produk AI

## Overview & Problem
Situs pemasaran konversi tinggi untuk produk asisten workflow AI, menonjolkan kejelasan nilai produk, demo interaktif, studi kasus terukur, dan harga yang transparan.

## Key Screens
1. **Home Landing** (\`home\`): Navbar sticky, Hero section dengan CTA jelas + mockup produk, social proof logo, 3-kolom fitur utama, FAQ accordion, dan footer terstruktur.
2. **Pricing Plans** (\`pricing\`): Toggle tagihan Bulanan/Tahunan, 3 kartu paket (Starter, Pro, Enterprise), dan tabel perbandingan fitur.
3. **Interactive Demo & Docs** (\`demo\`): Simulasi input prompt di sisi kiri dan output hasil di sisi kanan + panduan API ringkas.
4. **Book a Demo / Contact** (\`contact\`): Formulir jadwal demo enterprise dengan validasi yang ramah.

## Design Direction
- Gaya Glassmorphism modern yang bersih, kontras tinggi, fokus pada satu CTA utama per section tanpa gradient berlebihan.`,
  },
  {
    id: 'ecommerce-store',
    name: 'E-Commerce Storefront',
    tagline: 'Katalog toko online lengkap dengan halaman produk, keranjang belanja, checkout, dan riwayat pesanan.',
    platform: 'responsive',
    stack: 'react',
    stylePreset: 'ecommerce',
    primaryColor: '#d97706',
    prdMarkdown: `# E-Commerce Storefront

## Overview & Problem
Toko online modern untuk merek gaya hidup & perangkat kerja harian dengan navigasi cepat, pencarian instan, detail varian produk yang jelas, serta alur checkout tanpa hambatan.

## Key Screens
1. **Storefront Home** (\`storefront\`): Promo banner, kategori unggulan, grid produk terlaris dengan harga, rating, dan tombol Quick Add.
2. **Product Detail** (\`product-detail\`): Galeri produk, pilih varian warna/ukuran, stok real-time, ulasan pelanggan, dan tombol Tambah ke Keranjang.
3. **Shopping Cart & Checkout** (\`checkout\`): Ringkasan item keranjang, input kode promo, alamat pengiriman, pilihan kurir, dan ringkasan pembayaran.
4. **Order History** (\`orders\`): Daftar pesanan dengan badge status pengiriman (Diproses, Dikirim, Selesai) dan pelacakan resi.

## Design Direction
- Gaya E-Commerce hangat dan terpercaya, kartu produk rapi, angka harga sejajar dengan \`tabular-nums\`.`,
  },
  {
    id: 'fintech-mobile',
    name: 'Aplikasi Mobile Fintech',
    tagline: 'Aplikasi keuangan mobile-first: saldo utama, transfer cepat, mutasi transaksi, dan kartu virtual.',
    platform: 'mobile',
    stack: 'react',
    stylePreset: 'minimalist-mobile',
    primaryColor: '#059669',
    prdMarkdown: `# Aplikasi Mobile Fintech

## Overview & Problem
Aplikasi dompet digital dan manajemen keuangan pribadi untuk memantau saldo, mengirim uang dalam hitungan detik, membayar tagihan QRIS/utilitas, dan mengatur kartu virtual.

## Key Screens
1. **Home Wallet** (\`wallet-home\`): Header profil + notifikasi, kartu saldo utama dengan toggle visibilitas, 4 tombol aksi cepat (Transfer, Top Up, QRIS, Tagihan), dan daftar transaksi terbaru.
2. **Transfer & Send Money** (\`transfer\`): Kontak terbaru, input nominal besar yang nyaman di jempol, catatan transfer, dan tombol konfirmasi.
3. **Transactions & Insights** (\`transactions\`): Filter per kategori pengeluaran, ringkasan pemasukan vs pengeluaran bulan ini, dan daftar mutasi terkelompok per tanggal.
4. **Cards & Security** (\`cards\`): Kartu virtual & fisik, tombol bekukan kartu instan, batas transaksi harian, dan bottom navigation bar.

## Design Direction
- Gaya Minimalist Mobile dengan target sentuh minimal 44px, bottom navigation bar tetap di setiap layar, dan warna aksen emerald (\`#059669\`).`,
  },
];
