# CoverSay çalışma bağlamı

Yeni bir oturumda önce [Proje durumu](docs/proje-durumu.md) ve [Changelog](CHANGELOG.md) dosyalarını oku. Kullanıcının yeni yönlendirmesini bu kararlarla birleştir. Bir özellik değiştiğinde ilgili kararın durumunu ve changelog’u aynı değişiklikte güncelle.

- Uygulamayı `node --env-file-if-exists=.env server.js` ile yerelde çalıştır. `node --test` ile doğrula.
- Gerçek model çağrıları, kural tabanlı davranış ve örnek API yanıtları arasındaki farkı teslimde açıkça belirt. Ajan durumları gerçekleşen adımları göstermeli.
- Kapak arşivinin yazılı indeksini sürümle. Kaynak görsel dosyaları, kişisel kitap metinleri, mockup’lar, çalışma geçmişi, anahtarlar ve puanlama dışa aktarımları yerelde kalır.
- Üretim onayı ve GitHub paylaşım izni iki ayrı karardır. GitHub kilidini ve açık yayın onayını koru.
- Repo kapsamı dışında kalan yerel kitap arşivi `../kapak-inceleme-90` konumunda olabilir. Temiz klon yazılı indeksler için `data/benchmark` kullanır.
