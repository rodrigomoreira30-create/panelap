-- Recebido antes do controle por lançamentos (EventPayment), sem data.
-- Valor recebido do evento passa a ser: legacy_received + soma dos EventPayment.
--
-- Aditiva e sem perda: nenhuma linha é apagada, nenhum lançamento é criado, nenhuma data
-- é inventada e o campo antigo "received_amount" NÃO é alterado (fica como histórico).
ALTER TABLE "EventFinance" ADD COLUMN "legacy_received" DECIMAL(65,30) NOT NULL DEFAULT 0;

-- Preenchimento único: só eventos que têm valor no campo antigo e NENHUM lançamento —
-- exatamente o valor que o sistema exibia como recebido para eles. Eventos que já têm
-- lançamentos (ex.: Antonio, 15.000 antigos já contemplados nos 18.800 lançados) ficam
-- com 0, mantendo o recebido igual à soma dos lançamentos.
UPDATE "EventFinance" f
SET "legacy_received" = f."received_amount"
WHERE f."received_amount" > 0
  AND NOT EXISTS (SELECT 1 FROM "EventPayment" p WHERE p."finance_id" = f."id");
