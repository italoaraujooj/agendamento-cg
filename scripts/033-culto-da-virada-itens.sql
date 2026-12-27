-- ============================================================
-- 033: Culto da Virada: lista definitiva de itens da ceia
-- ============================================================
-- Troca a lista inicial (032) pela lista definida pela organização.
-- Arroz, farofa, refrigerantes e descartáveis saem da lista: ficam por conta
-- da organização (no ano passado muitas famílias levaram só isso).
--
-- Itens já escolhidos por alguma família não são apagados, só desativados
-- (virada_choices tem ON DELETE RESTRICT). Em 2026-12-27 ainda não havia
-- nenhuma inscrição.
-- Tudo numa transação.
-- ============================================================

BEGIN;

UPDATE public.virada_items i
SET active = false
WHERE EXISTS (SELECT 1 FROM public.virada_choices c WHERE c.item_id = i.id);

DELETE FROM public.virada_items i
WHERE NOT EXISTS (SELECT 1 FROM public.virada_choices c WHERE c.item_id = i.id);

INSERT INTO public.virada_items (category, name, detail, slots, position) VALUES
  ('salgados', 'Proteína', '1 kg: lombo bovino, lombo suíno, strogonoff, frango, peru, chester… assado ou com molho', 25, 1),
  ('salgados', 'Salpicão', '1 kg', 15, 2),
  ('salgados', 'Salada de macarrão, macarrão ao molho ou salada de maionese', '1,5 kg', 10, 3),
  ('salgados', 'Batata gratinada ou purê', '1,5 kg', 10, 4),
  ('salgados', '1 cento de salgados variados', NULL, 10, 5),
  ('salgados', 'Torta salgada grande', NULL, 10, 6),
  ('sobremesas', 'Sobremesa', 'Uma opção à sua escolha, em travessa grande', 20, 1);

COMMIT;
