# Kapak Atölyesi

Kitap fikrinden veya metninden kapak mockup’ı üretmek için yerel bir çalışma alanı. Yazar Mara Ellis’le konuşur. Sağ kanatta kararların kaynağı, strateji kaynakları ve seçilen ekip görünür. Görsel üretim için açık yazar onayı gerekir.

## Çalıştırma

Node.js 22 veya sonrası gerekir. Paket kurulumu gerekmez.

```bash
node --env-file-if-exists=.env server.js
```

Varsayılan adres [Kapak Atölyesi](http://127.0.0.1:3000). `PORT` ortam değişkeniyle farklı bir port seçilebilir. Görsel üretimi için Ayarlar’da oturumluk bir OpenAI anahtarı girilebilir veya `.env.example` dosyası `.env` olarak kopyalanıp `OPENAI_API_KEY` doldurulabilir. Görsel modeli `OPENAI_IMAGE_MODEL` ile seçilir. Sunucu yalnızca yerel makineden bağlantı alır.

## Yerel sürümün kapsamı

- Sohbet, TXT ve Markdown kitabı, görsel eklerin sınıflandırılması, seçenekli veya açık cevap ve atlama.
- Kural tabanlı yönetici, stratejist ve art direction akışı. İlk sürümde okuma adımı metni yerelde açar, LLM ile edebî analiz yapmaz. Metin kesiti ve brief, onayla başlatılan görsel üretim isteğine girer. Görsel ekler bu sürümde önizleme ve sınıflandırma içindir.
- Onay belirteci yalnızca onaylanan üç tasarımcı için kullanılabilir. Çıktılar açık oturumda görüntülenir ve PNG olarak indirilebilir.
- Benchmark, yan klasördeki ABCD indeksinin görsel notu hazır kayıtlarını kullanır. Tek başına kurulumda [31 baskılık veri setine](data/covers.json) döner. Kaynak kapaklar kullanıcı isteğiyle gösterilir. Çok Satanlar yakında görünümüdür.
- Personalar salt okunur. Dil tercihi, oturumluk API anahtarı ve çakışan stilleri engelleyen üç tercih Ayarlar’da bulunur. İngilizce dil seçeneği temel akış metinlerini değiştirir. Sohbet yerel tarayıcı verisinde tutulur.
- Yedi kişilik oylama, analist özeti ve matbaa işlemleri sonraki aşamadadır.

`node --test` katalog, eşleştirme, sunucu onay sınırı ve görsel API bağlantısını örnek API yanıtıyla sınar.
