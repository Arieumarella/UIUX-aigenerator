export const MCP_PROMPTS = [
    {
        name: 'kodingin-uiux-workflow',
        description: 'Alur kerja lengkap membuat project desain UI/UX di Kodingin: pilih platform & stack UI -> kuesioner/PRD -> buat project -> ekstrak sitemap -> desain screens di Kanvas -> iterasi & share preview.',
        arguments: [
            { name: 'idea', description: 'Ide produk atau aplikasi yang ingin didesain', required: true },
        ],
        render: (args) => ({
            description: 'SOP standar Kodingin untuk alur pembuatan project UI/UX',
            messages: [
                {
                    role: 'user',
                    content: {
                        type: 'text',
                        text: [
                            `Saya ingin membuat project UI/UX di Kodingin untuk ide: "${args.idea || 'Aplikasi baru'}".`,
                            '',
                            'Ikuti alur kerja aplikasi Kodingin secara persis:',
                            '1. Panggil `kf_get_catalogs` lalu tanyakan/konfirmasi pilihan `platform`, `targetStack` (HTML/React/Vue/Svelte), `stylePreset`, `brandColor`, dan `fontPairId`.',
                            '2. Jalankan `kf_generate_prd_questions` (projectType="uiux") dan ajukan pertanyaan klarifikasi penting kepada saya jika ada yang belum jelas, lalu jalankan `kf_generate_prd`.',
                            '3. Buat project via `kf_create_project` (projectType="uiux") dan lanjut `kf_extract_sitemap`.',
                            '4. Desain screen utama dengan `kf_generate_screen` lalu lanjutkan screen lainnya via `kf_batch_design_screens`.',
                            '5. Jika saya meminta revisi, gunakan `kf_chat_edit_screen` atau `kf_screen_comments`.',
                            '6. Di akhir, berikan ringkasan project, daftar screen, dan `workspaceUrl` / share link agar saya tinggal buka di browser.',
                        ].join('\n'),
                    },
                },
            ],
        }),
    },
    {
        name: 'kodingin-fullstack-workflow',
        description: 'Alur kerja lengkap membuat aplikasi Full-Stack di Kodingin: pilih stack independen per layer (Frontend, Backend, Database, ORM, Auth) -> kuesioner/PRD -> desain UI di Kanvas -> ekstrak App Spec -> bangun kode 4 tahap (db/api/client/infra) -> preview & export.',
        arguments: [
            { name: 'idea', description: 'Ide aplikasi full-stack yang ingin dibangun', required: true },
        ],
        render: (args) => ({
            description: 'SOP standar Kodingin untuk alur pembuatan aplikasi Full-Stack polyglot',
            messages: [
                {
                    role: 'user',
                    content: {
                        type: 'text',
                        text: [
                            `Saya ingin membangun aplikasi Full-Stack di Kodingin untuk ide: "${args.idea || 'Aplikasi Full-Stack baru'}".`,
                            '',
                            'Ikuti alur lengkap yang sama persis dengan UI Kodingin:',
                            '1. Panggil `kf_get_catalogs` untuk menampilkan daftar opsi per layer ke saya (`architecture`, `frontends`, `backends`, `databases`, `orms`, `authOptions`, `features`, `stylePresets`, `fontPairings`), dan biarkan saya memilih kombinasi stack sendiri (bukan paket bundel kaku).',
                            '2. Setelah stack disepakati, panggil `kf_generate_prd_questions` dengan `projectType="fullstack"` + `appConfig` lengkap, konfirmasi jawaban, lalu generate PRD lewat `kf_generate_prd`.',
                            '3. Panggil `kf_create_project` (`projectType="fullstack"` + `appConfig` + `prdMarkdown` + brand color/font), lalu jalankan `kf_extract_sitemap`.',
                            '4. Desain halaman utama dengan `kf_generate_screen` dan lengkapi halaman lain lewat `kf_batch_design_screens` agar tampilan UI & Live Preview tersedia di Kanvas.',
                            '5. Ekstrak spesifikasi teknis lewat `kf_extract_app_spec`, review entitas/endpoint/halaman bersama saya (edit via `kf_update_app_spec` bila perlu), lalu jalankan `kf_sync_spec_to_screens`.',
                            '6. Jalankan `kf_build_app` (4 tahap: db -> api -> client -> infra). Setelah selesai, laporkan jumlah file, warning/conflict, daftar endpoint/file utama, dan berikan `workspaceUrl` sehingga saya cukup membuka aplikasi Kodingin di browser untuk melihat Kanvas, File Explorer, Live Website Preview, serta Download ZIP.',
                        ].join('\n'),
                    },
                },
            ],
        }),
    },
];
