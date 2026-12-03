#!/usr/bin/env bash
# Demonstrație backend (fără interfață): parcurge fluxul UC-02 și arată persistența în PostgreSQL.
# Rulare: serverul pornit cu `npm start`, apoi `bash scripts/demo-flow.sh`. Necesită curl și node.
set -euo pipefail
API=${API:-http://localhost:3000/api}
JAR=$(mktemp); trap 'rm -f "$JAR"' EXIT
j() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);console.log($1)})"; }

echo "1) Autentificare ca student"
curl -sf -c "$JAR" -H 'Content-Type: application/json' \
  -d '{"email":"student@studyhub.test","password":"Demo12345"}' "$API/auth/login" | j 'r.user.email+" ("+r.user.role+")"'

echo "2) Generare test de exersare (Baze de date, 5 întrebări) – fără răspunsurile corecte"
TEST=$(curl -sf -b "$JAR" -H 'Content-Type: application/json' -d '{"subjectId":1,"count":5}' "$API/tests/practice")
echo "$TEST" | j 'r.questions.map(q=>"   - "+q.text).join("\n")'
ID=$(echo "$TEST" | j 'r.id')

echo "3) Trimitere răspunsuri (prima variantă la fiecare întrebare)"
ANSWERS=$(echo "$TEST" | j 'JSON.stringify({answers:r.questions.map(q=>({questionId:q.id,optionId:q.options[0].id}))})')
curl -sf -b "$JAR" -H 'Content-Type: application/json' -d "$ANSWERS" "$API/attempts/$ID/submit" \
  | j '"   Scor: "+r.correct+"/"+r.total+" ("+r.percent+"%)\n"+r.questions.map(q=>"   "+(q.isCorrect?"✔ ":"✘ ")+q.text).join("\n")'

echo "4) A doua trimitere este respinsă"
curl -s -o /dev/null -w "   HTTP %{http_code} (așteptat 409)\n" -b "$JAR" -H 'Content-Type: application/json' -d "$ANSWERS" "$API/attempts/$ID/submit"

echo "5) Progres citit din baza de date"
curl -sf -b "$JAR" "$API/me/progress?subject=1" \
  | j 'r.timeline.map(t=>"   "+t.finishedAt.slice(0,10)+": "+t.percent+"%").join("\n")+"\n"+r.chapters.map(c=>"   "+c.chapterName+": "+c.percent+"%"+(c.weak?"  ← de recapitulat":"")).join("\n")'
