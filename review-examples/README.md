# Bruno desktop reproduction collections

Run `node server.cjs` from this directory. The server listens only on 127.0.0.1. Open each numbered directory as a separate Bruno collection. Repeat the same steps on main and on the corresponding PR branch. These are expected results for comparison, not captured desktop runs.

| PR | Steps | Before | With patch |
| --- | --- | --- | --- |
| 10296 | Run the entire collection in sequence. Check the skipped entries. | Step 1, Step 2, Step 3 | Step 1, Step 3 |
| 10301 | In Safe Mode send Accept redirect with the console open. | Axios rejects the 302 in the pre-request script. | Console logs Accepted redirect 302 and the outer request returns 200. |
| 10246 | Send Save JSON response. Open the response save dialog and inspect the filename, then cancel. | response.txt | response.json |

The /items response has no Content-Disposition or filename extension. Stop the server with Ctrl+C when finished.
