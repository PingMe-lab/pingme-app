#!/usr/bin/env bash
# Run only in Google Cloud Shell, as the owner of the PingMe project.
set -euo pipefail
set +x
umask 077
project=pingme-3e1db
number=554844474436
app=1:554844474436:android:6cabb0361c549431a34011
pool=pingme-vercel
sa=pingme-send@$project.iam.gserviceaccount.com
sub=owner:pme51203-4834:project:pingme-app:environment:production
condition="assertion.sub=='$sub' && assertion.project_id=='prj_tXtR46pzssbZOgYo50SkV1X2p4YP' && assertion.owner_id=='team_TQre1itljgkTTcttMpQOEp4f'"
gc(){ gcloud --quiet --project="$project" "$@"; }
test "$(gc projects describe "$project" --format='value(projectNumber)')" = "$number" || { echo 'Akun belum memiliki akses ke PingMe.'; exit 1; }
echo "Akun aktif: $(gc auth list --filter=status:ACTIVE --format='value(account)')"
echo "Proyek $project. Hanya izin mengirim notifikasi dari PingMe produksi."
read -r -p 'Ketik YA untuk lanjut: ' ok </dev/tty
[[ "$ok" == YA ]] || exit 1
gc services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com fcm.googleapis.com
gc iam service-accounts describe "$sa" >/dev/null 2>&1 || gc iam service-accounts create pingme-send --display-name="PingMe FCM sender"
gc iam roles describe pingmeSender >/dev/null 2>&1 || gc iam roles create pingmeSender --title="PingMe notification delivery" --permissions=cloudmessaging.messages.create --stage=GA
test "$(gc iam roles describe pingmeSender --format='value(includedPermissions)')" = cloudmessaging.messages.create || { echo "Periksa izin peran pingmeSender";exit 1; }
gc iam workload-identity-pools describe "$pool" --location=global >/dev/null 2>&1 || gc iam workload-identity-pools create "$pool" --location=global --display-name="PingMe Vercel"
provider(){ gc iam workload-identity-pools providers "$@" --location=global --workload-identity-pool="$pool"; }
provider describe production >/dev/null 2>&1 || provider create-oidc production --issuer-uri=https://oidc.vercel.com/pme51203-4834 --allowed-audiences=https://vercel.com/pme51203-4834 --attribute-mapping=google.subject=assertion.sub --attribute-condition="$condition"
test "$(provider describe production --format='value(attributeCondition)')" = "$condition"
test "$(provider describe production --format='value(oidc.issuerUri)')" = https://oidc.vercel.com/pme51203-4834
test "$(provider list --format='value(name)'|wc -l)" -eq 1
gc iam service-accounts add-iam-policy-binding "$sa" --role=roles/iam.workloadIdentityUser --member="principal://iam.googleapis.com/projects/$number/locations/global/workloadIdentityPools/$pool/subject/$sub" >/dev/null
gc projects add-iam-policy-binding "$project" --member="serviceAccount:$sa" --role="projects/$project/roles/pingmeSender" --condition=None >/dev/null
echo 'Izin pengiriman selesai. Mengunduh konfigurasi publik Android.'
out=$(mktemp -d)/PingMe-Android.json
curl -fsS -H "Authorization: Bearer $(gc auth print-access-token)" "https://firebase.googleapis.com/v1beta1/projects/$project/androidApps/$app/config" | python3 -c '
import sys,base64,json,re
x=json.loads(base64.b64decode(json.load(sys.stdin)["configFileContents"]))
c=next(c for c in x["client"] if c["client_info"]["mobilesdk_app_id"]==sys.argv[1] and c["client_info"]["android_client_info"]["package_name"]=="id.pingme.app")
key=c["api_key"][0]["current_key"]
assert re.fullmatch(r"AIza[\w-]{35}",key)
print(json.dumps({"app":sys.argv[1],"project":"pingme-3e1db","key":key}))
' "$app" >"$out"
cloudshell download "$out"
