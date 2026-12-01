# CoverSay · Proje kararları ve devir notu

## Kesinleşen ürün kararları

CoverSay macOS’ta yerel çalışan açık kaynak bir kapak atölyesi olacak. Kullanıcı metin, TXT veya Markdown dosyası ya da birkaç cümlelik fikirle başlayabilir. Açılış sade bir sohbet. Mara yazarla konuşan tek ajan. Kullanıcı eksik kararları yanıtlayabilir, atlayabilir veya ekibe bırakabilir. Kaynağı belli kararlar sağ panelde düzeltilir. Plan değişirse yeni üretim için tekrar açık onay alınır.

Üretim düzeni Mara → Nadia (okur, pazar, konumlandırma ve yazılı benchmark) → Iris (art direction ve tasarımcıya özgü brief) → üç bağımsız tasarımcı → değerlendirme → kullanıcı seçimi. Standart turda yedi yerleşik tasarımcıdan üçü seçilir. Üç tasarımcı birbirinin işini görmeden ortak stratejiyi farklı görsel yöntemlerle çözer. İlk teslim fiziksel kitap mockup’ıdır. Düz üretim dosyası seçilen tasarımın ayrı teslim akışıdır.

Benchmark bir arama ve karşılaştırma sistemi. Nadia önce okur, tür ve raf yakınlığına bakar. Iris ve tasarımcılar bir tekniği incelerken farklı türlerden de örnek alabilir. Aynı kitap ve farklı baskılar ayrı kimliklerle tutulur. Seriler ayrı koleksiyon. Tekil arşivde fotoğraf, illüstrasyon, kolaj, tipografi ve grafik/desen ayırt edilir. Referansa bağlanan karar, tasarım ilkesini ve yeni hikâyeye nasıl uyarlandığını tarif eder.

## Bugün çalışanlar

- Yerel Node sunucusu, sohbet, kararlar, ekip, model/efor ayarları, kaynak önizlemesi ve onaylı görsel üretim. Canlı modda gerçek sağlayıcı çağrıları, kapalı olduğunda kural tabanlı plan vardır.
- Mara metni inceleyip soru sorabilir. Nadia ve Iris yazılı kayıtları alır. Üretime geçildiğinde tasarım çağrısı en fazla üç kaynak görsel teslim alabilir. Operasyon paneli gerçek durumları ve alınan/gönderilen briefleri gösterir. Duraklatma, sıradaki işlemi ve dönen yanıtın işlenmesini bekletir. Başlamış sağlayıcı isteği tamamlanabilir.
- Beş metin/görsel rol grubu için model yönlendirmesi, üç sağlayıcı bağlantısı, desteklenen efor ve çift görsel sağlayıcısı seçeneği; her modelin erişimi, kotası ve yetenekleri hesapla değişir.
- Benchmark’ta 775 tekil ABCD/önceki seçki, 78 seri, 1.235 Covering Photography kaydı, toplam 2.088. İlk koleksiyonların bir bölümü editoryal incelendi. Fotoğraflı ek arşiv kaynak ve otomatik görsel kontrolden geçti; 31 örneğin notu gözle yazıldı. Belirsizlik işaretleri korunur. Temiz klon kaynak görsel adreslerini kullanır. Yerel JPEG arşivi varsa çevrimdışı önizleme yapılır. Google metin ajanına referans görsel aktarımı için mevcut kod yerel JPEG gerektirir.
- Ekipte yedi tasarımcı ve özel görsel persona oluşturma, son/tüm işler matrisi, iki ajanı kıyaslama. Maliyet verisi kısmi; iş seçilme ve yazar puanı gerçek puanlardan geliyor.
- Yazar seçili kapağa üç adet 1–5 puan verebilir. İsteğe bağlı puanlar yerelde kuyruklanır. GitHub bağlantısı varsayılan kilitli; mevcut gönderim açık izin, oturumluk token ve yayın onayı gerektirir. Yayımlanan issue yalnızca toplu puanları içerir. Yerel dışa aktarma ayrı seçenek.
- Mockup kayıtları aynı tarayıcıda IndexedDB ile tutulur; son tur yan yana indirilebilir. Bu değişiklikten önce kapanan sekmenin çıktıları geriye dönük gelmez. Baskı ayrıntıları (ölçü, taşma, logo, alıntı, arka kapak) HTML prova üretir ve tarayıcıdan PDF kaydedilebilir.

## Canlı testten bildiklerimiz

- **Please Hold for the Deceased** fotoğraf/illüstrasyon yönlerinin, benchmark ve model kotalarının ilk smoke testiydi. June’un arşivsel yüz kompozisyonu kullanıcı tarafından beğenildi; eski çıktıların tamamı kalıcı saklanmadı.
- **The Last Shift at Low Water** canlı turunda Nadia beş arşiv kaydı seçti: The Locusts Have No King, Rock Springs, The Discovery of Slowness, Children are Civillians Too, Hemlock and After. Iris Leonie/Hemlock, Martin/Children ve Edith/Las llamadas perdidas eşleştirmesi yaptı. Hedefler sırasıyla karanlık iç mekânda metin bandı, yoğun fotoğrafta başlık levhası ve arşiv baskısı/paspartu idi. Üç mockup döndü. Google varyantları kota nedeniyle dönmedi. Üç görsel sekme kapanmadan indirilemedi. Bu tur, çıktının referansla görsel benzerliğini bağımsız olarak doğrulamadı.
- **I Came In Through Your Door** ile bağımsız tasarımcıların aynı ortak görsel şablona sıkışmaması, **You Gave Up on Yourself** ile aynı nesne/portreye yığılmaması gerektiği görüldü. Referanslardan nesneyi tekrar etmek yerine ölçek, kadraj, malzeme veya yerleşim ilkesini aktar.

## Açık işler ve kabul ölçütleri

| Durum | İş | Kabul ölçütü |
|---|---|---|
| Sırada | Yerel macOS uygulaması | Apple Silicon ve Intel kapsamını belirle. Terminal başlatıcısından uygulama paketine, dosya açma/sürükle-bırak ve yerel veri dizinine geç. Dağıtım, imza ve güncellemeyi ayrı doğrula. |
| Sırada | Ajan teslimlerini yapılandır | Her teslimde giriş, kaynak ID, kullanım nedeni, yeni kitaba aktarım, varsayım ve çıktı kaydı bulunmalı. Ajan sadece sahip olduğu aşamayı tamamlayan işi raporlasın. |
| Sırada | Persona derinliği ve ayrışma | Her tasarımcının araştırma alışkanlığı, kırmızı çizgileri, tercih ettiği araç/medyum ve karar ölçütleri tanımlansın. Aynı brief’in ilk turunda kör üretimle farklı yaklaşımlar ölçülsün. Yönetici/stratejist/art director ayrımı korunmalı. |
| Sırada | Benchmark doğrulama | Nadia için okur/raf, Iris için aktarılabilir tasarım ilkesi, tasarımcı için görsel teknik ağırlığı ayrı sıralansın. Fotoğraf arşivi ve az örnekli türlerde yanlış sınıflandırma örnekleri gözle doğrulanıp sürümlensin. |
| Plan | Yedi tasarımcı oyu ve revizyon | Yedi tasarımcının oyu ayrı kaydedilsin. Analist gerçek oyları özetlesin. Iris yalnızca gerekli adaya özgü revizyon notu versin; üst sınır iki. Her varyantın maliyeti, model kimliği ve seçimi kaydedilsin. |
| Plan | Özel ajan ve güçlü görsel araçlar | Varsayılan üç kişiyi koru. Kullanıcının talebiyle birden fazla/özel ajan ve model varyantı çalıştırma biçimi, maliyet ve çıktı sayısı üretim onayında görünür olsun. Modellerin fiilen desteklediği özellikleri test et. |
| Plan | Token’sız kullanıcı geri bildirimi | Önce yalnızca puan paketi yerelde önizlenir. Kullanıcı isterse GitHub issue taslağını kendi hesabıyla açıp yayımlar. Sorun bildir boş taslak açar. Otomatik telemetri yok. |
| Plan | Geri bildirimden sürüm çıkarma | Issue paketleri insan incelemesinden sonra şemaya göre içe alınır, tekrarları ayıklanır, kişisel metin veya görsel içermez. Prompt, persona ve değerlendirme değişiklikleri veri şeması/sürüm ile eşleştirilir; changelog ve test sonucu yayımlanır. |
| Açık | Baskı ve dosya desteği | Matbaa PDF/X, renk profili, taşma ve düz yüksek çözünürlüklü tasarım ayrı doğrulama ister. PDF/DOCX giriş kapsamı ve yerel görsellerin sağlayıcıya hangi onayla gönderileceği netleşmeli. |
| Açık | Cihazlar arası çalışma | Repo kodu ve yazılı indeks taşınır. Yerel proje, mockup ve ayarlar için açık dışa/içe aktarma tasarlanmalı. Kimlik bilgileri proje paketiyle taşınmaz. |
| Beklemede | Çok Satanlar | Şimdilik Yakında. Kaynak, zaman aralığı ve kullanım biçimi belirlenince aç. |

## Sürüm çalışma düzeni

Kodla birlikte `CHANGELOG.md` ve bu not güncellenir. Sürüm çıkmadan temiz klon, `node --test`, onaysız üretim engeli, mockup geri yükleme ve katalog sayısı kontrol edilir. Model veya ajan değişiminde örnek API testi ve gerçek kota/kimlik bilgisi olan canlı test sonuçları ayrı kaydedilir. Kaynak görselleri ve kişisel veriler yerelde kalır. Açık kaynak kod lisansı kaynak kapaklar için yeniden kullanım hakkı vermez.
