-- Demo veri (opsiyonel)
-- Bu dosya örnek veri eklemek için kullanılabilir



-- Örnek KB girişleri
INSERT INTO kb (title, body) VALUES 
('İade Politikası', 'Ürünlerinizi 14 gün içinde iade edebilirsiniz. Ürün orijinal ambalajında ve kullanılmamış durumda olmalıdır.'),
('Kargo Bilgileri', 'Ücretsiz kargo 150 TL ve üzeri alışverişlerde geçerlidir. Kargo süresi 1-3 iş günüdür.'),
('Teknik Destek', 'Teknik sorunlarınız için 7/24 destek hattımızdan yardım alabilirsiniz.')
ON CONFLICT DO NOTHING;

