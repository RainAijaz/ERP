// Handling a failure writes an audit entry in the same transaction. The audit
// entity is FK-restricted, so this code must exist before handling can commit.
exports.up = async function up(knex) {
  await knex.raw(`
    INSERT INTO erp.entity_type_registry (code, name, description)
    VALUES ('WHATSAPP_NOTIFICATION', 'WhatsApp Notification', 'WhatsApp notification handling audit activity')
    ON CONFLICT (code) DO NOTHING
  `);
};

exports.down = async function down(knex) {
  // Retain the lookup when history or an approval still references it.
  await knex.raw(`
    DELETE FROM erp.entity_type_registry
    WHERE code = 'WHATSAPP_NOTIFICATION'
      AND NOT EXISTS (SELECT 1 FROM erp.activity_log WHERE entity_type = 'WHATSAPP_NOTIFICATION')
      AND NOT EXISTS (SELECT 1 FROM erp.approval_request WHERE entity_type = 'WHATSAPP_NOTIFICATION')
  `);
};
