// Prints the SQL that stores a new pair of VAPID keys (Web Push, V3-04) in Vault and
// then shows the public key. Pipe it into psql, so the private key is never shown:
//   node scripts/oai/vapid-sql.mjs | ssh <host> "docker exec -i supabase-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 -q -t -A"
// Keys that are already stored are kept: new ones would cut off every device.
import { generateKeyPairSync } from "node:crypto"

const jwk = generateKeyPairSync("ec", {
  namedCurve: "P-256",
}).privateKey.export({ format: "jwk" })
const publicKey = Buffer.concat([
  Buffer.from([4]),
  Buffer.from(jwk.x, "base64url"),
  Buffer.from(jwk.y, "base64url"),
]).toString("base64url")

process.stdout.write(`do $$ begin
  if not exists (select 1 from vault.secrets where name in ('oai_vapid_public', 'oai_vapid_private')) then
    perform vault.create_secret('${publicKey}', 'oai_vapid_public');
    perform vault.create_secret('${jwk.d}', 'oai_vapid_private');
  end if;
end $$;
select decrypted_secret from vault.decrypted_secrets where name = 'oai_vapid_public';
`)
