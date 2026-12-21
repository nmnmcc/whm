#!/usr/bin/env bash
# peppol.sh DIRECTORY: puts the rules of Peppol BIS Billing 3.0 into DIRECTORY as two stylesheets, PEPPOL-EN16931-UBL.xsl
# and PEPPOL-EN16931-CII.xsl. OpenPEPPOL publishes them without a licence that allows copies, so they are fetched, and
# only once. SchXslt, which turns their Schematron into XSLT, comes from Maven Central. Every file has to match its
# checksum, and nothing that was fetched runs but as a stylesheet in Saxon.
set -euo pipefail
target=${1:?the directory to put the stylesheets in}
[ -f "$target/PEPPOL-EN16931-UBL.xsl" ] && [ -f "$target/PEPPOL-EN16931-CII.xsl" ] && exit 0
mkdir -p "$target"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

fetch() {
  curl --silent --show-error --fail --location --max-time 120 --output "$work/$2" "$1"
  echo "$3  $work/$2" | sha256sum --check --quiet
}
rules=https://raw.githubusercontent.com/OpenPEPPOL/peppol-bis-invoice-3/3.1.0/rules/sch
fetch "$rules/PEPPOL-EN16931-UBL.sch" PEPPOL-EN16931-UBL.sch \
  6436303f7a2c1a4bf5eddd5c89fb0c60e2d563cd725f2ab12b2fd5ad98680ad6
fetch "$rules/PEPPOL-EN16931-CII.sch" PEPPOL-EN16931-CII.sch \
  c59662cf01b1a770f65506aec04bd05b19e2687d402a2ad430b097ba8712d38e
fetch https://repo1.maven.org/maven2/name/dmaus/schxslt/schxslt/1.10.1/schxslt-1.10.1.jar schxslt.jar \
  4f4f21edab7b37f96ad59ae12a344d3510f1092ac46b6d81a4efa0120b73cb58

for syntax in UBL CII; do
  saxon-he "-s:$work/PEPPOL-EN16931-$syntax.sch" \
    "-xsl:jar:file:$work/schxslt.jar!/xslt/2.0/pipeline-for-svrl.xsl" \
    "-o:$work/PEPPOL-EN16931-$syntax.xsl"
done
mv "$work/PEPPOL-EN16931-UBL.xsl" "$work/PEPPOL-EN16931-CII.xsl" "$target/"
