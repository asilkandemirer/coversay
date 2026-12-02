# CoverSay macOS · yerel kabul ve dağıtım

## Yerel paket

En düşük macOS sürümü 13.5’tir; gömülü Node.js çalışma ortamının sistem gereksinimiyle aynıdır.

`npm run build:mac` `macos/runtime-version.txt` dosyasında sabitlenen resmi Node.js 24 LTS arm64/x64 paketlerini indirir, SHA-256 değerlerini kontrol eder, AppKit/WebKit kabuğunu iki mimaride derleyip universal birleştirir. Node.js lisansları pakete eklenir. DMG, CoverSay.app ve Applications kısayolunu içerir; kullanıcı Node.js veya Terminal kurmaz.

Derleme çalışma dizini FileProvider/iCloud klasöründeki kod imzalama metadata sorunlarını önlemek için `~/Library/Caches/CoverSayBuild` altındadır. Dağıtım dosyaları repodaki `dist/` klasörüne yazılır ve Git ile sürümlenmez. Paket yalnızca açık kaynak kodu, yazılı indeksler ve çalışma ortamını içerir. `.env`, çalışma geçmişi, kitap metinleri, üretilen görseller, SQLite dosyaları ve anahtarlar dışarıda kalır.

## Veri ve çıkış

Veriler `~/Library/Application Support/CoverSay/archive.sqlite` içindedir. Güncelleme veya uygulamayı değiştirme verileri silmez. Uygulama tek bir yerel loopback sunucusu başlatır; dışarıya port açmaz. Anahtarlar oturum belleğindedir. Çıkışta başlatılmış işlemler tamamlanabilirse sunucu sonucu diske yazar; sağlayıcıya ulaşmamış veya zaman aşımına uğramış sonuçların varlığı varsayılmaz.

## Kabul listesi

- Yeni kullanıcıda hiç bağlantı yoktur; rehberden sağlayıcı/anahtar kurulumu yapılabilir.
- Konuşma oluştur, uygulamayı kapat/aç ve konuşmayı yeniden bul.
- Tamamlanmış birkaç turu arşivde bul; büyük görseli aç ve indir.
- Aynı hikâyeyle yeni tur üretildiğinde önceki turu koru.
- Kütüphane filtresi/arama, boş sonuç, web sonucu, anahtarsız bekleme ve bağlantı sonrası analiz kuyruğunu doğrula.
- Dosya ekleme ve gerçek mikrofonu cihazda ayrıca dene; ücretli çağrıyı açıkça ayır.

## 2026-12-03 doğrulaması

48 otomatik test hem geliştirme ortamında hem uygulamaya gömülü Node.js 24 ile geçti. Apple Silicon Mac’te paket açıldı, dinamik yerel portta kayıt doğrulandı ve uygulama yeniden açıldığında önceki konuşma ile tamamlanmış turlar arşivde görüntülendi. Yeni kullanıcı, filtreler, ekip/model panelleri, iki dil ve API rehberi örnek sağlayıcı yanıtlarıyla tarayıcıda kontrol edildi. Bu doğrulamada gerçek kitap indirmesi veya ücretli model çağrısı yapılmadı. Gerçek mikrofon ve Intel donanım kabulü ayrıca yapılmalıdır.

## Genel dağıtım

Şimdiki paket yalnızca ad hoc kod imzalı yerel test paketidir. [Apple’ın dağıtım doğrulaması](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution) için Apple Developer üyeliği, Developer ID Application sertifikası, hardened runtime, notarizasyon ve staple adımları gerekir. Bunlar yokken paket notarize edilmiş veya bütün Mac’lerde uyarısız açılacak diye sunulmaz.

GitHub release önce taslak tutulur. Yerel kabul tamamlandıktan sonra imza durumu açıkça belirtilerek yayın kararı verilir. Universal derleme Intel cihaz kabulünün yerine geçmez. İndirmeler yayınlandığında `Genel` altındaki sürüm alanının güncelleme sorgusu Mac release bağlantısını gösterir; uygulama paketi üzerinde git merge çalıştırmaz.
