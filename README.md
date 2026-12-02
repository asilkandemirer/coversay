# CoverSay

Kitap fikrinden veya kitap metninden kapak mockup’ları üreten yerel kapak atölyesi. macOS uygulaması ürün hedefidir. Bu sürüm, yerel tarayıcı arayüzü ve Mac başlatıcısıyla çalışır.

## Mac uygulaması

Yerel test paketi bir macOS uygulamasıdır; Terminal veya ayrı Node.js kurulumu istemez. DMG içindeki CoverSay’i Applications klasörüne sürükleyip aç. Apple Silicon ve Intel çalıştırılabilir dosyaları pakette birlikte bulunur; gerçek cihaz testi Apple Silicon’da yapılır.

0.6.0 önce yerel kabul içindir. Bu paket ad hoc imzalıdır; Developer ID imzası ve Apple notarizasyonu tamamlanmadan doğrulanmış genel dağıtım olarak sunulmaz. [Mac test ve dağıtım notları](docs/macos.md).

## Temiz klondan çalıştırma

Node.js 24 LTS veya sonrası gerekir. Ek paket kurulumu gerekmez.

```bash
git clone https://github.com/asilkandemirer/coversay.git
cd coversay
node --env-file-if-exists=.env server.js
```

[Çalışma alanı](http://127.0.0.1:3000/#work) varsayılan olarak bu bilgisayarda açılır. Mac’te `./CoverSay.command` sunucu hazır olduğunda tarayıcıyı 3012 portunda açar. Terminal açık kalmalıdır.

Canlı akış için **Ayarlar → Bağlantılar** bölümünde sağlayıcını test ederek bağla, **Modellerle planla** seçeneğini aç ve kaydet. İstersen yerel `.env` dosyasında `.env.example` alanlarını kullanabilirsin.

0.4.0’da bağlantı ekleme anahtarı sağlayıcıya göre tanır veya sağlayıcı seçmeni ister; yalnızca o sağlayıcıda test geçince hesabın desteklenen modelleri listelenir. Yönetim ve tasarım kartlarında sadece model/efor seçilir. “Modellerle planla” açıkken gerçek metin modeli çağrıları yapılır; kapalıyken hazır kurallarla plan çıkar. Görsel üretim iki durumda da ayrıca onay gerektirir. Anahtarlar sunucu belleğinde kalır; sayfa yenilenince bağlantı sürer, sunucu kapanınca oturumluk anahtarlar silinir.

Sohbette önerilen üç tasarımcıyı ekleyip çıkarabilir, bir kişi/tüm ekip/yalnızca özel persona ile çalışabilir ve tek veya çift görsel model seçebilirsin. Çıktı sayısı tasarımcı sayısı × model sayısıdır. Stil kilidi, serbest not ve isteğe bağlı etiketleri bütün tasarımcılara görsel sınır olarak uygular; bağımsız araştırma korunur.

## Dil, yazarla çalışma ve kütüphane

0.5.0’da sabit Türkçe ve İngilizce arayüz metinlerinin sözlüğü `public/language.js` dosyasındadır. Mara metinden bilinen bilgileri tekrar sormaz; kalan her karar yanıtlanır, ekibe bırakılır veya açıkça atlanır. “Tüm süreci ekibe bırak” yaratıcı kararları öneri olarak doldurur. Yazar adı ve yayın zamanı uydurulmaz. Canlı model yoksa öneriler hazır kurallardan gelir.

Raf komşuları sohbet içinde yatay kaydırılır; bütün kütüphane aranabilir. “Web’de ara”, [Open Library kitap aramasını](https://openlibrary.org/dev/docs/api/search) kullanır. Tam eşleşen veya açılan web sonucu kütüphaneye eklenir. Nadia’nın incelemesi arka planda çalışır; bağlantı yoksa bilgi kaydedilir ve analiz bağlantı eklenene kadar bekler. Teknik bir içe aktarma düğmesine gerek yoktur. Görsel elde edilemezse yalnızca bibliyografik inceleme kaydedilir.

Kullanıcı tarafından bulunan yeni kayıtlar `~/Library/Application Support/CoverSay/library-additions.json` içinde kaynak ve model bilgisiyle kalıcı saklanır. Repodaki `data/benchmark/library-additions.json` yalnızca dağıtılan yazılı indeks ekleri içindir. Bu sürümlenebilir yazılı veri daha sonra GitHub’da incelenebilir; otomatik yayın yapılmaz. İnsan incelemesi yapılmamış model analizleri editoryal doğrulanmış gibi gösterilmez. Tasarımcılar hiçbir başka tasarımcının adını, sayısını veya teslimini almaz; kendi araştırmasını ve tekil tasarımını geliştirir.

## Proje bağlamı

- [Proje kararları, canlı test bulguları ve yol haritası](docs/proje-durumu.md)
- [Changelog](CHANGELOG.md)
- [Ajan çalışma sözleşmesi ve değerlendirme düzeni](docs/ajan-sozlesmesi.md)
- [Araştırma notları](docs/arastirma.md)

2.088 kaydın yazılı indeksi repoda bulunur. Kaynak kapak görselleri hak sahiplerine aittir ve repo bu görsel dosyalarını dağıtmaz. Tarayıcı, yerel arşiv bulunamazsa kaynak adreslerini kullanır. Kod MIT lisanslıdır.

`node --test` ile katalog, üretim onayı, model yönlendirmesi ve hata akışı örnek sağlayıcı yanıtlarıyla sınanır.

0.3.0 geliştirme sürümünde Ayarlar’daki sürüm alanından GitHub sorgusu yapılabilir. GitHub kilidini kapatıp kaydetmek gerekir; sorgu puan veya kitap metni göndermez. Güncelleme yalnızca temiz `main` dalına, gösterilen commit için uygulanır. Uygulama sonrası terminalde sunucuyu durdurup `npm start` ile yeniden başlat ve sayfayı yenile. Geliştirme dalındaki çalışmaların üzerine otomatik güncelleme yapılmaz.


## Kalıcı çalışma arşivi

Konuşmalar, tüm kapak turları ve yüklenen görseller `~/Library/Application Support/CoverSay/archive.sqlite` içinde yerelde tutulur. Sunucu her başarılı görseli tarayıcı yanıtından önce kaydeder. Yeni üretim önceki turları silmez. Sol menüdeki **Kapak arşivi** geçmiş görselleri, çalışma geçmişi ise konuşmaları açar.

Eski tarayıcı kayıtları aynı adresteki uygulama ilk açıldığında eklenerek taşınır; kaynak localStorage ve IndexedDB kopyaları silinmez. Codex’te kalmış ama hiç kaydedilmemiş/önceden silinmiş veriler yeniden oluşturulamaz. Başka tarayıcı veya origin içindeki eski kayıtlar o ortamda uygulama açıldığında taşınır. **Veriler ve paylaşım → Tüm arşivi yedekle** konuşma ve görselleri içeren yerel bir JSON yedeği indirir. Arşivler, anahtarlar ve kişisel veriler GitHub’a veya uygulama paketine alınmaz.

**Bağlantılar → API anahtarını nasıl eklerim?** rehberi sağlayıcı seçimini, anahtar oluşturmayı, bağlantı testini ve model seçimini anlatır. API kullanımı sağlayıcının hesabında ücretlendirilir. Anahtarlar bu sürümde oturum belleğindedir; uygulama kapanınca yeniden eklenir.

```bash
npm test
npm run build:mac
```

Derleme resmi Node.js 24 LTS çalışma ortamlarını HTTPS üzerinden indirir ve SHA-256 ile doğrular. Üretilen DMG/ZIP dosyaları `dist/` altındadır. Kaynak Node.js lisansları pakete eklenir. Sürüm geçmişinin yerel kaynağı `data/releases.json` ve `CHANGELOG.md` dosyalarıdır.
