#!/bin/sh
# يجمّع مجلد Space جاهزاً للرفع: sh build-space.sh /tmp/zahla-audar-space  ثم ارفعه إلى Space (git push أو واجهة الرفع).
set -e; O=${1:-/tmp/zahla-audar-space}; H=$(dirname "$0"); rm -rf "$O"; mkdir -p "$O"
cp "$H"/hf-space/Dockerfile "$H"/hf-space/README.md "$H"/audar.py "$H"/service.py "$H"/start.sh "$H"/fetch-models.py "$O"/
cp -r "$H"/voiceprints "$O"/; cp "$H"/../voice-lexicon/lexicon.json "$O"/
echo "جاهز: $O"; ls "$O"
