-- ============================================================
-- 034: Culto da Virada: família que não consegue levar nada
-- ============================================================
-- A família pode confirmar presença marcando "Desta vez não consigo levar
-- nada" (brings_nothing), sem escolher itens. O nome dela não aparece em
-- nenhuma lista pública; só a organização vê, no painel.
--
-- A função ganha uma versão com p_brings_nothing. A versão antiga (8
-- parâmetros, da 032) continua existindo para o site já publicado não
-- quebrar até o deploy; pode ser apagada depois.
-- Pode rodar de novo. Tudo numa transação.
-- ============================================================

BEGIN;

ALTER TABLE public.virada_registrations
  ADD COLUMN IF NOT EXISTS brings_nothing boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.virada_save_registration(
  p_access_token text,
  p_create boolean,
  p_contact_name text,
  p_contact_phone text,
  p_adults integer,
  p_teens integer,
  p_children integer,
  p_item_ids uuid[],
  p_brings_nothing boolean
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
  v_nothing boolean := coalesce(p_brings_nothing, false);
BEGIN
  IF v_nothing AND cardinality(v_ids) > 0 THEN
    RAISE EXCEPTION 'sem_item_com_itens';
  END IF;
  IF NOT v_nothing AND cardinality(v_ids) = 0 THEN
    RAISE EXCEPTION 'sem_itens';
  END IF;

  IF p_create THEN
    INSERT INTO virada_registrations (access_token, contact_name, contact_phone, adults, teens, children, brings_nothing)
    VALUES (p_access_token, p_contact_name, p_contact_phone, p_adults, p_teens, p_children, v_nothing)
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
        brings_nothing = v_nothing,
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

REVOKE ALL ON FUNCTION public.virada_save_registration(text, boolean, text, text, integer, integer, integer, uuid[], boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.virada_save_registration(text, boolean, text, text, integer, integer, integer, uuid[], boolean) TO service_role;

COMMIT;
