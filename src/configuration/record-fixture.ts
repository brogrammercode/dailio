import type { PGlite } from "@electric-sql/pglite";

export async function seedRecordRuntime(db: PGlite) {
  await db.exec(`
      INSERT INTO op.staff_role_permissions VALUES
        ('2A','4A','custom.records.create','custom-record-type',''),
        ('2A','4A','custom.records.create','custom-record-type','7A');
      UPDATE op.module_revisions SET
        stages='[{"id":"14A","label":"Intake"},{"id":"14B","label":"Closed"}]',
        fields='{"7A":{"label":"Code","archived":false,"required":true,"requiredIn":[],"unique":true},
          "7C":{"label":"Inspected","archived":false,"required":false,"requiredIn":[],"defaultValue":false},
          "7D":{"label":"Amount","archived":false,"required":false,"requiredIn":["14B"],"unique":false},
          "7E":{"label":"Due date","archived":false,"required":false,"requiredIn":[],"unique":false},
          "7F":{"label":"Rate","archived":false,"required":false,"requiredIn":[],"unique":true},
          "7G":{"label":"Archived","archived":true,"required":false}}'
        WHERE business_id='2A' AND module_id='6A';
      INSERT INTO op.module_fields VALUES
        ('7D','2A','6A','10A','money'),('7E','2A','6A','10A','date'),
        ('7F','2A','6A','10A','decimal'),('7G','2A','6A','10A','short-text');
      CREATE TABLE op.module_activations (business_id text,module_id text,revision integer,disabled_at timestamptz,
        FOREIGN KEY (business_id,module_id,revision) REFERENCES op.module_publications(business_id,module_id,revision));
      INSERT INTO op.module_activations VALUES ('2A','6A',1,NULL),('2B','6B',1,NULL);
      CREATE TABLE op.custom_records (id text PRIMARY KEY,business_id text,module_id text,record_type_id text,
        revision integer,stage_id text,values jsonb,created_by text,effect_id text UNIQUE,created_at timestamptz DEFAULT clock_timestamp(),
        UNIQUE(business_id,module_id,record_type_id,id),UNIQUE(business_id,module_id,record_type_id,id,revision),UNIQUE(business_id,record_type_id,id),
        FOREIGN KEY (business_id,created_by,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
          DEFERRABLE INITIALLY DEFERRED,
        FOREIGN KEY (business_id,module_id,revision) REFERENCES op.module_publications(business_id,module_id,revision));
      CREATE TABLE op.custom_unique_values (
        business_id text,module_id text,record_type_id text,field_id text,value_digest text,record_id text,
        PRIMARY KEY (business_id,record_type_id,field_id,value_digest),
        FOREIGN KEY (business_id,module_id,record_type_id,record_id) REFERENCES op.custom_records(business_id,module_id,record_type_id,id));
      CREATE TABLE op.business_entitlements (business_id text, capability text,starts_at timestamptz,ends_at timestamptz,revoked_at timestamptz);
      INSERT INTO op.business_entitlements VALUES
        ('2A','custom-records',clock_timestamp(),NULL,NULL),('2B','custom-records',clock_timestamp(),NULL,NULL);
      CREATE TABLE op.module_activation_providers (business_id text,module_id text,provider_key text);
      CREATE TABLE op.business_provider_readiness (business_id text,provider_key text,verified_at timestamptz,revoked_at timestamptz);
      GRANT SELECT ON op.module_activations,op.custom_records,op.business_entitlements,
        op.module_activation_providers,op.business_provider_readiness TO fixture_directory;
      GRANT INSERT ON op.custom_records,op.custom_unique_values TO fixture_directory;
    `);
  for (const table of [
    "module_activations",
    "custom_records",
    "custom_unique_values",
    "business_entitlements",
    "module_activation_providers",
    "business_provider_readiness",
  ]) {
    await db.exec(`
        ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY fixture_scope ON op.${table} TO fixture_directory
          USING (business_id=nullif(current_setting('dailio.business_id',true),''))
          WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),''));
      `);
  }
  await db.exec(`
CREATE TABLE op.module_relationships (
  field_id text PRIMARY KEY,
  business_id text NOT NULL,
  module_id text NOT NULL,
  source_type_id text NOT NULL,
  target_type_id text NOT NULL,
  cardinality text NOT NULL CHECK (cardinality IN ('one-to-one','one-to-many','many-to-many')),
  FOREIGN KEY (business_id,module_id,source_type_id,field_id) REFERENCES op.module_fields(business_id,module_id,record_type_id,id),
  FOREIGN KEY (business_id,target_type_id) REFERENCES op.custom_record_types(business_id,id),
  UNIQUE (business_id,module_id,source_type_id,field_id,target_type_id,cardinality)
);
CREATE TABLE op.custom_record_links (
  id text PRIMARY KEY,
  business_id text NOT NULL,
  module_id text NOT NULL,
  source_type_id text NOT NULL,
  source_record_id text NOT NULL,
  source_revision integer NOT NULL,
  field_id text NOT NULL,
  target_type_id text NOT NULL,
  target_record_id text NOT NULL,
  cardinality text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (business_id,module_id,source_type_id,source_record_id,source_revision) REFERENCES op.custom_records(business_id,module_id,record_type_id,id,revision),
  FOREIGN KEY (business_id,target_type_id,target_record_id) REFERENCES op.custom_records(business_id,record_type_id,id),
  FOREIGN KEY (business_id,module_id,source_type_id,field_id,target_type_id,cardinality) REFERENCES op.module_relationships(business_id,module_id,source_type_id,field_id,target_type_id,cardinality),
  UNIQUE (business_id,source_record_id,field_id,target_record_id)
);
CREATE UNIQUE INDEX op_relationship_single_target ON op.custom_record_links (business_id,field_id,source_record_id) WHERE cardinality='one-to-one';
CREATE UNIQUE INDEX op_relationship_single_source ON op.custom_record_links (business_id,field_id,target_record_id) WHERE cardinality IN ('one-to-one','one-to-many');
CREATE INDEX op_relationship_incoming ON op.custom_record_links (business_id,target_record_id,id);

ALTER TABLE op.module_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.module_relationships FORCE ROW LEVEL SECURITY;
CREATE POLICY module_relationships_scope ON op.module_relationships TO fixture_directory
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.custom_record_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.custom_record_links FORCE ROW LEVEL SECURITY;
CREATE POLICY custom_record_links_scope ON op.custom_record_links TO fixture_directory
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

GRANT SELECT, INSERT ON op.module_relationships, op.custom_record_links TO fixture_directory;


  `);
}
