-- ============================================================
-- 032: Culto da Virada: inscrição das famílias e ceia coletiva
-- ============================================================
-- Página pública /culto-da-virada: cada família confirma presença (adultos,
-- adolescentes e crianças) e escolhe o que vai levar para a ceia, numa lista
-- de pratos, bebidas e descartáveis. Não há pagamento.
--
-- Cada item tem um número de vagas (slots): 1 = só uma família leva;
-- N = até N famílias; nulo = sem limite. Quando as vagas acabam, o item
-- fica "Esgotado". A reserva das vagas é feita pela função
-- virada_save_registration, que trava os itens escolhidos para que duas
-- famílias não fiquem com a última vaga ao mesmo tempo.
--
-- As tabelas ficam com RLS ligado e sem policies: só as rotas de API, com o
-- service role, leem e escrevem (a página é pública e não tem sessão).
-- Gestão: a mesma permissão da confraternização (manage_confraternizacao).
--
-- As tabelas da confraternização (confra_*) não são alteradas.
-- Pode rodar de novo. Tudo numa transação.
-- ============================================================

BEGIN;

-- 1. Dados do evento (linha única) -----------------------------------------
CREATE TABLE IF NOT EXISTS public.virada_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  title text NOT NULL DEFAULT 'Culto da Virada 2026/2027',
  event_date date,
  event_time text,
  location text,
  map_url text,
  -- Último dia de inscrição/alteração (inclusive, horário de Brasília)
  registrations_until date,
  -- Estimativa de público, para acompanhar no painel
  expected_people integer NOT NULL DEFAULT 250 CHECK (expected_people >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.virada_settings (id, title, event_date, event_time, location, registrations_until, expected_people)
VALUES (true, 'Culto da Virada 2026/2027', '2026-12-31', '22h', 'Igreja Cidade Viva Campina Grande', '2026-12-31', 250)
ON CONFLICT (id) DO NOTHING;

-- 2. Itens da ceia -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.virada_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL
    CHECK (category IN ('salgados', 'sobremesas', 'frutas', 'bebidas', 'descartaveis')),
  name text NOT NULL,
  -- Quantidade sugerida / observação ("travessa para 15 pessoas")
  detail text,
  -- Vagas: 1 = não repete; nulo = sem limite
  slots integer CHECK (slots IS NULL OR slots >= 1),
  position integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS virada_items_order_idx
  ON public.virada_items (category, position);

-- 3. Famílias inscritas ------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.virada_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Link pessoal para ver e alterar a inscrição (sem login)
  access_token text NOT NULL UNIQUE,
  -- Nome da pessoa ou da família, exibido na lista de quem leva cada item
  contact_name text NOT NULL,
  -- Privado: só a organização vê
  contact_phone text NOT NULL,
  adults integer NOT NULL DEFAULT 0 CHECK (adults BETWEEN 0 AND 50),
  teens integer NOT NULL DEFAULT 0 CHECK (teens BETWEEN 0 AND 50),
  children integer NOT NULL DEFAULT 0 CHECK (children BETWEEN 0 AND 50),
  status text NOT NULL DEFAULT 'confirmed'
    CHECK (status IN ('confirmed', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (adults + teens + children >= 1)
);

CREATE INDEX IF NOT EXISTS virada_registrations_status_idx
  ON public.virada_registrations (status);

-- 4. O que cada família leva -------------------------------------------------
CREATE TABLE IF NOT EXISTS public.virada_choices (
  registration_id uuid NOT NULL
    REFERENCES public.virada_registrations(id) ON DELETE CASCADE,
  -- RESTRICT: item escolhido não é apagado, só desativado
  item_id uuid NOT NULL REFERENCES public.virada_items(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (registration_id, item_id)
);

CREATE INDEX IF NOT EXISTS virada_choices_item_idx
  ON public.virada_choices (item_id);

ALTER TABLE public.virada_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.virada_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.virada_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.virada_choices ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.virada_registrations IS
  'Famílias inscritas no Culto da Virada (página pública /culto-da-virada)';

-- 5. Salvar inscrição reservando as vagas ------------------------------------
-- Cria (p_create = true) ou altera a inscrição do token e troca as escolhas.
-- Item sem vaga ou desativado gera erro 'esgotado:<nome>' ou
-- 'indisponivel:<nome>' e nada é gravado. Quem já tinha o item mantém a vaga
-- mesmo que o limite tenha sido reduzido depois.
CREATE OR REPLACE FUNCTION public.virada_save_registration(
  p_access_token text,
  p_create boolean,
  p_contact_name text,
  p_contact_phone text,
  p_adults integer,
  p_teens integer,
  p_children integer,
  p_item_ids uuid[]
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg uuid;
  v_item record;
  v_taken integer;
  v_ids uuid[] := ARRAY(SELECT DISTINCT unnest(coalesce(p_item_ids, '{}')));
BEGIN
  IF cardinality(v_ids) = 0 THEN
    RAISE EXCEPTION 'sem_itens';
  END IF;

  IF p_create THEN
    INSERT INTO virada_registrations (access_token, contact_name, contact_phone, adults, teens, children)
    VALUES (p_access_token, p_contact_name, p_contact_phone, p_adults, p_teens, p_children)
    RETURNING id INTO v_reg;
  ELSE
    SELECT id INTO v_reg
    FROM virada_registrations
    WHERE access_token = p_access_token AND status = 'confirmed'
    FOR UPDATE;
    IF v_reg IS NULL THEN
      RAISE EXCEPTION 'nao_encontrada';
    END IF;
    UPDATE virada_registrations
    SET contact_name = p_contact_name,
        contact_phone = p_contact_phone,
        adults = p_adults,
        teens = p_teens,
        children = p_children,
        updated_at = now()
    WHERE id = v_reg;
  END IF;

  IF (SELECT count(*) FROM virada_items WHERE id = ANY (v_ids)) <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'item_inexistente';
  END IF;

  -- Trava os itens sempre na mesma ordem (evita deadlock entre inscrições)
  FOR v_item IN
    SELECT i.id, i.name, i.slots, i.active,
           EXISTS (SELECT 1 FROM virada_choices c WHERE c.registration_id = v_reg AND c.item_id = i.id) AS mine
    FROM virada_items i
    WHERE i.id = ANY (v_ids)
    ORDER BY i.id
    FOR UPDATE OF i
  LOOP
    CONTINUE WHEN v_item.mine;
    IF NOT v_item.active THEN
      RAISE EXCEPTION 'indisponivel:%', v_item.name;
    END IF;
    IF v_item.slots IS NOT NULL THEN
      SELECT count(*) INTO v_taken
      FROM virada_choices c
      JOIN virada_registrations r ON r.id = c.registration_id
      WHERE c.item_id = v_item.id AND r.status = 'confirmed' AND r.id <> v_reg;
      IF v_taken >= v_item.slots THEN
        RAISE EXCEPTION 'esgotado:%', v_item.name;
      END IF;
    END IF;
  END LOOP;

  DELETE FROM virada_choices WHERE registration_id = v_reg AND NOT (item_id = ANY (v_ids));
  INSERT INTO virada_choices (registration_id, item_id)
  SELECT v_reg, unnest(v_ids)
  ON CONFLICT DO NOTHING;

  RETURN v_reg;
END;
$$;

REVOKE ALL ON FUNCTION public.virada_save_registration(text, boolean, text, text, integer, integer, integer, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.virada_save_registration(text, boolean, text, text, integer, integer, integer, uuid[]) TO service_role;

-- 6. Lista inicial de itens (estimativa para ~250 pessoas / ~70 famílias) ----
-- Só entra se a lista ainda estiver vazia; depois é editada no painel.
INSERT INTO public.virada_items (category, name, detail, slots, position)
SELECT v.category, v.name, v.detail, v.slots, v.position
FROM (VALUES
  ('salgados', 'Proteína (frango, peru, lombo, chester etc., assado ou ao molho)', 'Uma travessa que sirva cerca de 15 pessoas', 12, 1),
  ('salgados', 'Arroz (branco, à grega ou com passas)', 'Uma travessa grande', 6, 2),
  ('salgados', 'Salpicão', 'Uma travessa grande', 8, 3),
  ('salgados', 'Salada de macarrão ou maionese', 'Uma travessa grande', 6, 4),
  ('salgados', 'Batata gratinada ou purê', 'Uma travessa grande', 5, 5),
  ('salgados', 'Farofa', 'Uma travessa', 5, 6),
  ('salgados', 'Salada verde ou natalina', 'Uma travessa', 4, 7),
  ('salgados', '1 cento de salgados', 'Coxinha, empada, enroladinho, pastel etc.', 10, 8),
  ('salgados', 'Torta salgada ou pão recheado', 'Uma forma grande', 6, 9),
  ('salgados', 'Sanduíches naturais', '20 unidades', 4, 10),
  ('sobremesas', 'Bolo decorado de Ano Novo', 'Para o momento da virada (só uma família)', 1, 1),
  ('sobremesas', 'Pavê ou torta doce', 'Uma travessa grande', 6, 2),
  ('sobremesas', 'Pudim', 'Uma forma grande', 4, 3),
  ('sobremesas', 'Mousse ou creme gelado', 'Uma travessa', 4, 4),
  ('sobremesas', 'Bolo simples', 'Uma forma média', 5, 5),
  ('sobremesas', '1 cento de docinhos', 'Brigadeiro, beijinho, cajuzinho etc.', 4, 6),
  ('frutas', '1 kg de uvas', 'Lavadas', 6, 1),
  ('frutas', '1 melancia média cortada', 'Em pedaços, num recipiente com tampa', 3, 2),
  ('frutas', '2 abacaxis descascados e cortados', NULL, 3, 3),
  ('frutas', '3 mangas descascadas e cortadas', NULL, 2, 4),
  ('frutas', '8 tangerinas', NULL, 3, 5),
  ('bebidas', '2 refrigerantes de 2 litros', 'Gelados, se possível', 30, 1),
  ('bebidas', '2 litros de suco', 'Pronto ou já preparado', 15, 2),
  ('bebidas', '1 fardo de água mineral', '12 garrafas de 500 ml', 6, 3),
  ('bebidas', '1 saco de gelo', '5 kg, entregue na chegada', 6, 4),
  ('descartaveis', 'Pratos descartáveis', '1 pacote com 50', 6, 1),
  ('descartaveis', 'Copos descartáveis (300 ml)', '1 pacote com 100', 6, 2),
  ('descartaveis', 'Garfos descartáveis', '1 pacote com 50', 6, 3),
  ('descartaveis', 'Colheres de sobremesa descartáveis', '1 pacote com 50', 6, 4),
  ('descartaveis', 'Guardanapos', '2 pacotes com 50', 4, 5),
  ('descartaveis', 'Sacos de lixo de 100 litros', '1 rolo', 2, 6)
) AS v(category, name, detail, slots, position)
WHERE NOT EXISTS (SELECT 1 FROM public.virada_items);

COMMIT;
