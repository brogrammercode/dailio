import type { PGlite } from "@electric-sql/pglite";

export async function seedCustomerFormReleases(db: PGlite) {
  await db.exec(`
    CREATE TABLE op.customer_form_releases(
      business_id text,purpose_id text,module_id text,record_type_id text,revision int,field_ids text[],
      released_by text,effect_id text UNIQUE,PRIMARY KEY(business_id,purpose_id,revision),
      FOREIGN KEY(business_id,module_id,revision) REFERENCES op.module_publications(business_id,module_id,revision),
      FOREIGN KEY(business_id,released_by,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
        DEFERRABLE INITIALLY DEFERRED
    );
    GRANT SELECT,INSERT ON op.customer_form_releases TO fixture_directory;
    ALTER TABLE op.customer_form_releases ENABLE ROW LEVEL SECURITY;
    ALTER TABLE op.customer_form_releases FORCE ROW LEVEL SECURITY;
    CREATE POLICY fixture_form_release ON op.customer_form_releases TO fixture_directory
      USING(business_id=current_setting('dailio.business_id',true))
      WITH CHECK(business_id=current_setting('dailio.business_id',true) AND released_by=current_setting('dailio.actor_id',true));
  `);
}

export async function seedModuleQrPurpose(db: PGlite, qrCode: string) {
  await db.exec(`
    CREATE TABLE op.module_qr_purposes (
      id text PRIMARY KEY,business_id text,module_id text,purpose text,label text,customer_qr uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE
    );
    INSERT INTO op.module_qr_purposes VALUES ('16A','2A','6A','custom-form','Request intake','${qrCode}');
    GRANT SELECT ON op.module_qr_purposes TO fixture_directory;
    ALTER TABLE op.module_qr_purposes ENABLE ROW LEVEL SECURITY;
    ALTER TABLE op.module_qr_purposes FORCE ROW LEVEL SECURITY;
    CREATE POLICY fixture_module_qr ON op.module_qr_purposes TO fixture_directory
      USING(business_id=current_setting('dailio.business_id',true));
  `);
}
