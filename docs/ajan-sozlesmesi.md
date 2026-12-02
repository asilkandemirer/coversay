# Ajan çalışma sözleşmesi · coversay-0.5.0

System prompt bir karakter biyografisinden daha fazlasıdır. Beş katman birlikte sürümlenir: kaynak ve onay kuralları, rolün sahip olduğu karar, persona çalışma yöntemi, o tura ait görev, yapılandırılmış teslim. `agents.js` rol ve teslim şemasını; `public/personas.js` araştırma alışkanlıklarını; `agent-policy.js` bilgi sınırlarını ve katalog sıralamasını taşır. Persona değişikliği de davranış değişikliğidir; prompt sürümü, changelog ve kabul örnekleri birlikte güncellenir.

## Bilgi sınırları

| Rol | Bildiği | Sahip olduğu çıktı | Sonraki role aktarılabilen |
|---|---|---|---|
| Mara | Yazar metni, yanıtları ve raf seçkisi | Kanıtlı bulgular ve ayrı yaratıcı öneriler; sabit soru sırasını arayüz yönetir | Kitabın semantik brief’i |
| Nadia | Kitap, yazar kararları, Mara’nın semantik brief’i ve kendi yazılı kataloğu | Okur, raf, vaat; kişisel araştırma gerekçeleri | Kitabın semantik stratejisi |
| Iris | Kitap, semantik strateji, kendi kataloğu ve persona yöntemleri | Üç tamamlayıcı tasarımcı; kişiye özel açık tasarım problemi ve ayrışma gerekçesi | Yöneticiye ekip seçimi ve açıklama; serbest görev metni tasarımcıya aktarılmaz |
| Tasarımcı | Kitap, yazar kararları, yalnızca raf uyumu, kendi çalışma sorusu ve kendisine göre sıralanmış katalog | Kişisel referans araştırması, özgün yorum, İngilizce üretim promptu | Kendi mockup’ı ve karar kaydı |
| Analist | Kitabın hedefi ve anonim nihai adaylar | Uyum, okunurluk, ayrışma ve duygu değerlendirmesi | Gerekçeli değerlendirme |

Yazarın en fazla üç raf komşusu herkesçe bilinir; bu kapaklar tasarım referansı değildir. Aynı başlığın diğer baskıları da araştırma havuzundan çıkarılır. Seriler tek kitap yerine yanlışlıkla seçilmesin diye kişisel tasarım araştırmasına dahil edilmez. Nadia’nın, Iris’in veya başka tasarımcının referans listesi/görseli aktarılmaz. Ortak brief alanları `premise`, `readerPromise`, `emotionalArc`, `tensions`, `guardrails`, `openQuestions` olur; bunlar referans kitap veya kompozisyon reçetesi içermez.

Her tasarımcı iki aşamada çalışır. Yazılı araştırma aşamasında 0–3 referansını kendisi seçer ve her biri için neden, tasarım ilkesi ve yeni hikâyeye aktarımı yazar. İnceleme aşamasında yalnızca kendi seçtiği görselleri alır; görsel ulaştırılamadıysa yazılı kanıtla sınırlı olduğunu bilir. Google metin ajanında görsel girdi için halen yerel JPEG arşivi gerekir; bu durum referans başına teslim kanıtında görünür. Ardından görsel promptunu tamamlar. İki görsel modeli aynı tasarımcının bu tek özgün fikrini iki kez yorumlar; farklı tasarımcılar birbirinin promptunu veya sonucunu görmez.

## Persona ve görev ayrışması

Nell insan jesti ve boya; Kit mekânsal yanılsama ve sert biçim; Martin tek simge ve hiyerarşi; Leonie kadraj dışı olay ve fotoğraf; Edith malzeme üzerinde fiziksel iz; Rafi parçalar arası çatışma ve kolaj; June harfin kendisinin görüntü olması üzerinden araştırır. Mizaç, algı odağı, çalışma ritüeli, risk ve öz eleştiri de sürümlenir. Persona sadece medyum filtresi değildir: neyi fark ettiği, neden beğendiği, nasıl çalıştığı ve neyi reddettiği açıklanır.

Iris, ortak bir yüz/nesne/palet/yerleşim empoze etmez. Başlangıçta önerdiği üçlüde yöntem, anlatı bakışı, kompozisyon ve başlık davranışı bakımından ayrışma arar. Kod bu ilk öneride üç farklı çalışma eksenini doğrular. Yazar kendi ekibini seçerse sayı 1–19 olabilir; tek kişi veya yalnızca özel persona da geçerlidir. Iris yazarın seçimini değiştirmeden yöneticiye kişi başına öneri hazırlar. Bunlar tasarımcıya aktarılmaz. Sunucu tasarımcı için kendi yönteminden türeyen açık soruyu oluşturur; önceki strateji metni dahil hiçbir ajan teslimi tasarımcı girdisine eklenmez. İstem tekil bir iş tanımlar; meslektaş/aday/ekip sayısından söz etmez. Referans çakışması yasak değildir: tasarımcıların bağımsız seçim yapması ve farklı bir ilkeyi gerekçelendirmesi gerekir. Gerçek görsel çeşitlilik canlı kabul turunda ayrıca değerlendirilir.

Yazarın stil notu ve etiketleri `authorStyle` ile bütün aşamalara taşınır. `locked` açıkken bunlar görsel üretimin bağlayıcı sınırlarıdır, kapalıyken tercihtir. Ortak bir stil kilidi aynı referansı, nesneyi veya yerleşimi paylaşma izni değildir. Tasarımcı, sınırlar içinde kendi araştırmasını ve görsel yöntemini korur.

## Değişiklikleri nasıl değerlendireceğiz?

Önce aynı kitap ve kararlarla sabit bir küçük set çalıştırılır: psikolojik gerilim, edebî kurgu/kara mizah, karakter ağırlıklı roman ve kurgu dışı. Her prompt sürümünde model, efor, görev, referans nedenleri, kullanım verisi ve çıktı kaydı saklanır. İlk tur kördür; revizyon ilk tur sonuçlarına karıştırılmaz.

Kontroller ikiye ayrılır. Otomatik sözleşme testleri yazar seçkisinin dışlanması, başka ajan referanslarının taşınmaması, üç ayrı görev, üretim onayı, model çiftinin doğruluğu ve kısmi hata davranışını sınar. İnsan değerlendirmesi ise adayları önce isimlerini görmeden kitapla uyum, başlık okunurluğu ve rafta ilgi bakımından puanlar; sonra aynı turdaki nesne, kadraj, teknik ve tipografik mantık tekrarına bakar. Tek bir beğenilen kapak bütün personanın değişmesi için yeterli kanıt sayılmaz.

Puanlar otomatik olarak promptları değiştirmez. GitHub’da izinle yayımlanan anonim puan paketi insan incelemesine girdi olur; hangi prompt değişikliğini neden yaptığımız sürümlenir ve aynı set yeniden değerlendirilir. Henüz canlı modellerle 0.3.0 karşılaştırması yapılmadı; fixture testleri davranış sınırlarını doğrular, estetik kaliteyi ölçmez.


## Dil, sorular ve yeni kitap indeksleme

Sabit soruların Türkçe ve İngilizce karşılıkları `public/language.js` içindedir. Mara `findings` alanında yalnızca kanıtlı bilgi verir; yaratıcı önerilerini `proposals` alanında ayırır. Yazarın ekibe bıraktığı yaratıcı kararlar bu önerilerle tamamlanır. Yazar adı veya yayın zamanı önerilemez; yazar yanıtlar ya da açıkça atlar. Her iki dilde sıcak, açık ve doğal yayıncılık dili kullanılır.

Nadia’nın `index-book` görevi yalnızca seçilmiş kamuya açık kitap kaydı ve elde edilmiş kapak görselini alır. `libraryIndex` tür, teknik, etiketler, kompozisyon, tipografi, raf konumu ve sınırları içerir. Görsel erişilemezse görsel gözlem uydurulmaz. Model bilgisi, kaynak, inceleme zamanı ve görsel kanıt durumu yazılı ek indekste saklanır. İnsan kontrolü olmadan editoryal onay verilmez. Bu veri GitHub’a otomatik yayımlanmaz.
