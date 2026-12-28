git config user.name github-actions; git config user.email github-actions@users.noreply.github.com
git add -f ear/out && git commit -qm "Recordings from $1" && for i in 1 2 3 4 5 6; do git pull -q --rebase origin "$GITHUB_REF_NAME" && git push -q origin "HEAD:$GITHUB_REF_NAME" && exit 0; sleep $((i * 5)); done; exit 1
