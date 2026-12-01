# CoverSay

Kitap fikrinden veya kitap metninden kapak mockup’ları üreten yerel kapak atölyesi. macOS uygulaması ürün hedefidir. Bu sürüm, yerel tarayıcı arayüzü ve Mac başlatıcısıyla çalışır.

## Temiz klondan çalıştırma

Node.js 22 veya sonrası gerekir. Ek paket kurulumu gerekmez.

```bash
git clone https://github.com/asilkandemirer/coversay.git
cd coversay
node --env-file-if-exists=.env server.js
```

[Çalışma alanı](http://127.0.0.1:3000/#work) varsayılan olarak bu bilgisayarda açılır. Mac’te `./CoverSay.command` sunucu hazır olduğunda tarayıcıyı 3012 portunda açar. Terminal açık kalmalıdır.

Canlı akış için **Ayarlar → Bağlantılar** bölümünde kullanacağın sağlayıcıyı bağla, **Canlı ajanlar** seçeneğini aç ve kaydet. Anahtarlar açık oturumda tutulur. İstersen yerel `.env` dosyasında `.env.example` alanlarını kullanabilirsin.

## Proje bağlamı

- [Proje kararları, canlı test bulguları ve yol haritası](docs/proje-durumu.md)
- [Changelog](CHANGELOG.md)
- [Araştırma notları](docs/arastirma.md)

2.088 kaydın yazılı indeksi repoda bulunur. Kaynak kapak görselleri hak sahiplerine aittir ve repo bu görsel dosyalarını dağıtmaz. Tarayıcı, yerel arşiv bulunamazsa kaynak adreslerini kullanır. Kod MIT lisanslıdır.

`node --test` ile katalog, üretim onayı, model yönlendirmesi ve hata akışı örnek sağlayıcı yanıtlarıyla sınanır.
