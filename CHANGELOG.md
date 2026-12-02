# Changelog

## 0.6.2 — 2026-12-03 (yerel Mac testi)

- Çalışma listesinde satırları ekran yüksekliğine yayan grid kaldırıldı. Geçmiş 36 px satırlar ve 2 px aralıklarla üstten dizilir; uzun başlıklar kesilir, tam metin üzerine gelince görünür.
- Ayarlar dört başlıkta birleştirildi: Genel, Bağlantılar, Modeller, Tasarım tercihleri. Veri/paylaşım ve sürüm bilgileri Genel altında; sürüm geçmişi ile paylaşım ayrıntıları kısa önizlemeden genişletilir.
- Dil için sistem açılır menüsü yerine iki doğrudan seçim düğmesi. Diğer select kontrollerinde ince çizgili ok; ayrıntılarda dolu sistem üçgenleri yerine üç nokta. Değişiklik yokken kaydetme alanı görünmez.
- Ortak arşiv açılırken bekleme süresi WAL geçişinden önce ayarlanır; başka süreçteki kısa yazma kilidi açılışı düşürmez. Ayrı süreç ve gerçek SQLite kilidiyle regresyon kontrolü eklendi.
- Doğrulama: 49 otomatik test; Chrome’da satır yüksekliği/konumu, dört ayar başlığı, Türkçe–İngilizce geçişi/kaydı ve ayrıntı açma-kapama kontrol edildi.

## 0.6.1 — 2026-12-03 (yerel Mac testi)

- Filtre seçenekleri için boşken de ayrılan sabit yükseklikte tek satır; açma, seçme, kaldırma ve kapatma kitap ızgarasını aşağı/yukarı kaydırmaz. Dar alanda yatay kaydırma vardır, etiketler ikinci satıra geçmez.
- Seçimden sonra grup açık kalır; aynı seçeneğe tekrar basınca seçim kalkar. Önceki grupların seçimleri alt satırda çıkarılabilir etiketler olarak kalır. Tümü alanı sonuç adediyle birlikte görünür; × aramayı ve bütün filtreleri temizler.
- İndeksleme öncesi araştırma için on farklı kitap, kaynakları ve araştırma sorularıyla belgelendi. Kitaplar indirilmedi ve analiz edilmiş katalog kaydı olarak eklenmedi.
- Doğrulama: 48 otomatik test geçti. Chrome’da seçim/kaldırma, gruplar arası seçim, sıfırlama, tek satır ve sabit kitap başlangıç konumu kontrol edildi.

## 0.6.0 — 2026-12-03 (yerel Mac kabulü; dağıtım yayımlanmadı)

- Kütüphane sadeleştirildi: tek arama alanı, seçince kapanan Tür/Teknik/Yıl/Koleksiyon filtreleri, anlaşılır Türkçe/İngilizce kategori adları ve düğmesiz kapak kartları. Raf komşuları kitap projesi içinde kalır.
- Eşleşmeyen aramanın web seçeneği aynı alanda görünür. Tam eşleşen veya açılan sonuç metadata olarak kalıcı eklenir; Nadia analizi tekli arka plan kuyruğunda çalışır. API yoksa indirme/model çağrısı yapılmadan bağlantı beklenir; sağlayıcı bağlandığında kuyruk sürer. İnsan incelemesi ve model analizi ayrıdır.
- Ayarlar Genel, Bağlantılar, Modeller, Tasarım tercihleri, Veriler ve paylaşım, Sürüm ve gelişmeler olarak bölündü. Tarihli yerel sürüm notları eklendi. İlk API bağlantısı için sağlayıcıya özgü dört adımlı rehber.
- Tasarımcı ve görsel model seçimi ayrı panellere taşındı. Sohbette kısa plan özeti, son adımda kitap/yazar/ekip/model/çıktı sayısı ile açık üretim onayı bulunur; mesaj kutusundaki iç içe kaydırma ve düğme çakışması kaldırıldı.
- SQLite ile yerel kalıcı arşiv: sınırsız konuşma geçmişi, ayrı üretim turları, bütün başarılı görseller, yüklenen görseller ve anahtarsız ayarlar. Başarılı sağlayıcı yanıtı tarayıcıya iletilmeden kaydedilir; eski bir hata kaydı başarılı görselin üzerine yazamaz.
- Eski localStorage/IndexedDB kayıtları eklenerek taşınır; kaynaklar silinmez. Kapak arşivi sohbetten ayrı galeri ve büyütme/indirme sunar. Tüm arşiv yedeği indirilebilir. Kişisel arşiv ve görseller yayın paketinden dışlanır.
- AppKit/WKWebView Mac uygulaması, uygulamaya gömülü doğrulanmış Node.js 24 LTS, Apple Silicon/Intel universal çalıştırılabilir dosya, uygulama simgesi ve Applications kısayollu DMG/ZIP derlemesi. Oturum anahtarları pakete yazılmaz. Uygulama kapanırken devam eden sunucu yanıtlarına kayıtlarını tamamlamaları için süre tanınır.
- Doğrulama: 48 sözleşme/API/arşiv/filtre testi geliştirme ortamında ve gömülü Node.js 24 ile geçti. Bağlantısız yeni kullanıcı, örnek arama akışı ve Türkçe/İngilizce ekranlar tarayıcıda; açılış, kalıcı kayıt ve yeniden açılan arşiv Apple Silicon Mac uygulamasında doğrulandı. Kullanıcı yönlendirmesi gereği gerçek kitap indirmesi ve ücretli model çağrısı yapılmadı. Genel dağıtım için Developer ID/notarizasyon, gerçek mikrofon ve Intel cihaz kabulü henüz tamamlanmadı.

## 0.5.0 — 2026-12-03 (yerel geliştirme)

- Türkçe/İngilizce sabit arayüz, soru, seçenek, ses ve hata metinleri `public/language.js` sözlüğüne taşındı. Yer tutuculu metinler aynı sözlükten biçimlenir. Mara’nın dil kılavuzu gerçek model istemine de eklenir; dil değişince sabit yönetici mesajları ve ekranlar güncellenir. Yazarın yazdığı metin çevrilmez.
- Kitap adı ve yazar adı kontrol listesine eklendi. Yazı veya dosya girişinde aynı soru sırası kullanılır; metinden bilinen tür ve çocuk okuru tekrar sorulmaz. Diğer seçeneği serbest yanıtı açar. Açıkça atlanan bilgiler panelden yeniden düzenlenebilir.
- Tüm süreci ekibe bırak düğmesi ve metinle aynı yönerge yaratıcı kararları öneri olarak doldurur. Canlı Mara kanıtlı bulguları ve yaratıcı önerileri ayrı alanlarda döndürür. Yazar adı ve yayın zamanı uydurulmaz; yanıt veya açık atlama beklenir. Kısmen seçilmiş raf komşuları korunur.
- Raf seçkisi sohbet içinde yatay kaydırılabilir. Arama bütün kataloğu tarar; daha fazla göster ile sonuçların tamamına erişilir. Kütüphane kısayolu ve Open Library web araması eklendi.
- Web’de bulunan kitap Nadia ile analiz edilip `data/benchmark/library-additions.json` içine yazılı kaynak/analiz kaydı olarak atomik kaydedilir. Yeni kayıt tüm oturumlarda kütüphaneye ve araştırmaya katılır. Görsel yoksa görsel analiz yapılmış sayılmaz; model analizi editoryal doğrulama olarak işaretlenmez. Bu dosya ileride GitHub incelemesine alınabilir; otomatik yayın yoktur, anahtar/metin/görsel baytları dosyaya yazılmaz.
- `coversay-0.5.0`: tasarımcıya başka tasarımcı, ekip sayısı, aday listesi, serbest Iris görevi veya önceki ajan teslimi gönderilmez. Yalnızca kitap, yazar kararları, raf uyumu ve kendi çalışma sorusu/kataloğu taşınır. Yedi personanın dikkat, mizacı, ritüeli, risk alma ve öz eleştiri ölçütleri derinleştirildi; portreleri iki dilde gösterilir.
- Sabit üçlü yerine metin ve kullanım geçmişine duyarlı seçim; katalogdaki eşit puanlı kayıtlar için kitap ve personaya özgü sıralama. Iris geçmiş kullanım bilgisiyle daha az çalışmış uygun yöntemleri değerlendirir. Bu değişiklik gerçek modellerde estetik çeşitlilik garantisi değildir.
- Mikrofon dalgası gerçek AudioContext ses seviyelerinden çizilir; iptal/durdurma/görünüm değişiminde ses kaynakları kapanır. Gönder düğmesinin boş metin, kayıt, transkripsiyon ve okuma durumları düzenlendi; Enter ile gönderim korundu.
- Doğrulama: 42 otomatik sözleşme ve API testi; Türkçe/İngilizce tarayıcıda bilinen bilgiyi atlama, Diğer, Enter, raf sırası, tüm süreci devretme ve gerçek Open Library araması. Gerçek mikrofon/donanım, ücretli transkripsiyon ve yeni personalarla canlı görsel çeşitlilik henüz sınanmadı. Kapsamlı indeks ve kütüphane genişletmesi sonraki çalışma.

## 0.4.0 — 2026-12-02 (yerel geliştirme)

- Bağlantı yönetimi model seçiminden ayrıldı. Yalnızca eklenmiş/sunucuda tanımlanmış sağlayıcılar listelenir. Ekleme penceresi anahtar önekinden sağlayıcı önerir; belirsiz anahtarda elle seçim gerekir. Test yalnızca seçilen sağlayıcıya gider. Başarıdan sonra erişilebilir model listesi ve Çalışır etiketi kaydedilir; başarısız yeni anahtar çalışan bağlantının yerine geçmez.
- Test edilmiş anahtarlar sunucu belleğinde tutulur; sayfa yenilenince korunur, sunucu kapanınca oturumluk anahtarlar silinir. Model kartları sadece doğrulanmış bağlantıların desteklenen modellerini gösterir; bu kartlarda anahtar girişi yoktur.
- Grok 4.7/4.6 için xAI Responses API, yapılandırılmış teslim ve modelin desteklediği efor seviyeleri. Gemini 2.5 eforu düşünme bütçesine çevrilir. Görsel modellere efor alanı gönderilmez/gösterilmez.
- Sohbette önerilen üç tasarımcı başlangıç seçimi olur; 1–19 yerleşik/özel tasarımcı eklenip çıkarılabilir. Tüm ekip veya yalnızca özel personalar seçilebilir. Canlı modda değişen ekip için Iris görevleri yeniden hazırlar. Büyük ekiplerde aynı anda en fazla üç tasarımcı çalışır.
- Tek/çift görsel model seçimi sohbetin üretim planında da yapılır. Tasarımcı × model sayısı ve toplam çıktı onaydan önce görünür. İki varyantlı tek tasarımcı turunda sonuçlarda model adları ayırt edilir.
- Stil kilidinde serbest not, isteğe bağlı hazır etiketler ve kilitleme. Kilitli not/etiketler bütün planlama, kişisel araştırma ve görsel üretim promptlarına bağlayıcı görsel sınır olarak taşınır; personaların bağımsız yorumları korunur.
- Canlı ajanlar anahtarı “Modellerle planla” olarak açıklandı. CoverSay/GitHub sürüm alanının çerçevesi kaldırıldı; teknik bilgiler açılır bölümde, bağlantı durumu yeşil/sarı/kırmızı noktalı etiketlerde gösterilir.
- Doğrulama: 33 test; yalıtılmış, örnek sağlayıcı yanıtları kullanan tarayıcıda anahtar tanıma/test/yenileme, Grok eforu, 1/7/özel persona seçimi, çift model ve onaydan iki sonuca kadar tam tur. Gerçek Grok/ücretli görsel üretim denenmedi; estetik çeşitlilik ayrıca canlı değerlendirme ister.

## 0.3.1 — 2026-12-02 (yerel geliştirme)

- Ajan bazlı metin/görsel model tablosu kaldırıldı. Yönetim ekibi (Mara, Nadia, Iris, Analist) ve tasarım ekibi için iki ortak metin modeli/efor ayarı; bütün tasarımcılar için bir genel görsel model çifti var. Eski ayarlar iki gruba taşınır; eski ajan görsel atamaları üretimde kullanılmaz.
- Model listeleri oturumda eklenen veya sunucuda tanımlı API bağlantılarına göre daralır. Bağlantı yoksa tek, pasif bağlantı seçeneği gösterilir. Sunucu yalnızca bağlantı var/yok bilgisini paylaşır.
- Sürüm kartı ayarların kaydırılan alanına taşındı; stil/model alanıyla üst üste binmesi giderildi. Stil tercihleri görsel dil, kompozisyon, renk ve vurgu gruplarına ayrıldı; aynı grupta yeni tercih eskisinin yerini alır. Üç tercih sınırı görünür.
- Yazma alanında sesle giriş, durdurma ve iptal. OpenAI bağlantısı varsa MediaRecorder kaydı `gpt-transcribe` ile yazıya çevrilir; yoksa destekleyen tarayıcının konuşma tanıma hizmeti kullanılır. Ses yalnızca mikrofon düğmesiyle başlar; metin input’ta düzenlenir, otomatik gönderilmez. İzin hatası, iptal, geç gelen yanıtlar ve mikrofon kaynaklarının kapanması ele alınır.
- Gerçek mikrofon kaydı ve ücretli transkripsiyon çalıştırılmadı; ses olayları ve sağlayıcı yanıtları test doubles ile sınandı. Yerleşim tarayıcı ekran görüntüsüyle kontrol edildi.

## 0.3.0 — 2026-12-02 (yerel geliştirme)

- Ayarlarda çalışan sürüm, commit, prompt sürümü ve GitHub güncelleme sorgusu. İncelenen commit yalnızca temiz `main` dalına fast-forward ile uygulanır; yeniden başlatma adımı açık gösterilir. GitHub kilidi sorguyu ve uygulamayı kapsar.
- Sorular yazma alanına bağlı kalır. Seçenek tek tıkla yanıtlanır; metinle yanıt, tek soruyu ekibe bırakma ve geçme korunur.
- Yazar raf seçkisinde kapaklı öneriler, arama, teknik filtresi ve üç kitap sınırı/sayacı. Benchmark ve çalışma alanı aynı seçkiyi gösterir. Eski sabitlenen kitaplar raf seçkisine taşınır.
- `coversay-0.3.0` prompt sözleşmesi: semantik ortak brief, role ait araştırma gerekçesi, Iris’in tasarımcıya özel görevleri ve yedi tasarımcının araştırma/beğeni/yöntem/kırmızı çizgileri. Tasarımcılar kişisel katalog araştırmasından sonra kendi seçtikleri görselleri inceler; önceki ajanların kapakları veya referans listeleri aktarılmaz. Yazar seçkisi ve aynı başlığın başka baskıları araştırmadan dışlanır.
- İki görsel model açıkça atanabilir; aynı sağlayıcının farklı modelleri de desteklenir. Onayda toplam çıktı ve model çifti görünür. Eksik anahtar ve yinelenen model üretimden önce durur. Kısmi hatada başarılı çıktı saklanır, yalnızca başarısız varyant yeni onayla yeniden denenir.
- Kapatılan GPT Image 1.5 yerine GPT Image 2.6 Flare varsayılanı ve eski ayarların taşınması. Puanların yerel kuyruk durumu ve yeni GitHub yayınlarının makbuzu görünür.
- Doğrulama: sağlayıcı yanıtlarıyla API ve izolasyon testleri; geçici Git depolarıyla güncelleme, değişiklik koruma ve ayrışma testleri; yerel tarayıcıda soru, seçki ve ayarlar akışı. Gerçek ücretli model çağrısı yapılmadı. Bu sürüm henüz GitHub’a yayımlanmadı.

## 0.2.0 — 2026-12-01

- Mara’nın okuma ve soru kartları, düzenlenebilir proje kararları, Nadia ve Iris teslimleri, bağımsız tasarımcı çağrıları ve onay kapısı.
- OpenAI, Anthropic ve Google bağlantıları, ajan başına metin modeli ve desteklenen efor, tasarımcı başına görsel model ve çift sağlayıcı seçeneği.
- 775 tekil kapak, 78 seri ve 1.235 Covering Photography ön kapağı için yazılı indeks. Medyum filtreleri ve ajanın altında açılan referanslar.
- Ekip, özel tasarımcı, puan matrisi, toplu GitHub geri bildirimi ve yerel dışa aktarma.
- Yerel mockup kaydı ve yan yana indirme, isteğe bağlı ölçülü baskı provası, tutarlı arayüz yazı tipi ve pencere düzeni.
- Mac başlatıcısı sunucu hazır olunca tarayıcıyı açar. Yerel geliştirme henüz imzalı bir macOS uygulaması olarak paketlenmedi.

## 0.1.0

- Yerel kapak atölyesi, ilk benchmark, üç tasarımcı ve açık üretim onayı.
