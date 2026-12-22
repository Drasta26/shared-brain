# Safety

**Prompt injection** is when hidden or hostile text tricks an AI into following someone else's orders. Nobody can promise to stop it completely, and we don't. Instead, this tool limits what a tricked AI can do.

## Built into the code

No setting, role or chat message turns these off.

- **You are asked in a window, not through the AI.** Sending work, answering a reviewer, saving a decision, deleting work, and changing the team, roles or mode all need a Yes in a window on your computer. The AI can't answer it through this tool. No window or no answer means No. Switching back to "only when I ask" never needs a Yes.
- **There are no exceptions for sending.** Automatic and scheduled reviews also wait for your Yes. The window names each company and the exact model.
- **The AI can't wear you down.** After a No, or no answer, windows pause. The pause gets longer each time.
- **Only the newest version is sent,** unless you ask for the earlier one too.
- **Reviewers can only write text back.** They get no tools, no file access and no way to run commands.
- **Reviewers never write to your computer.** The tool saves their answers itself, only inside the shared folder.
- **Fixed addresses.** Work goes only to the AI companies listed in `src/providers.js`, or to Ollama on your own computer. Ollama's cloud models are refused: a model must be listed by Ollama as stored on your computer.
- **Feedback is marked as untrusted.** Every line from another AI is quoted. Hidden characters are removed, images are blocked, and most web links are made inactive. An unusual link can still get through, so don't click links in feedback.
- **Keys stay out of reach.** No model is shown your API keys. A request that contains one of your keys, or something that looks like a common type of key, is stopped before it is sent.
- **OpenRouter privacy.** Requests through OpenRouter only allow services that say they don't keep or train on the text.
- **Settings are kept apart.** They are not in the shared folder, so a program that only uses that folder can't change them. If another program changes saved feedback, the tool notices and won't send it on.
- **Nothing is lost by accident.** Old versions and past decisions are never overwritten. They go only when you delete them.
- **No finding is quietly skipped.** A decision can't be saved until every finding has an answer.
- **Limits.** At most 5 reviewers, 3 replies per reviewer, and 200 questions a day.

## What it can't do

- **It can't stop your main AI from changing the work.** The window guards what this tool sends, saves and changes. It can't guard what your main AI writes in the chat or does with other tools. The AI is told to treat feedback as opinion and to wait for your OK, but that is an instruction, not a lock. Keep your app's own approval prompts on.
- **It can't stop an AI that controls your computer.** An AI or program that can click on your screen, run commands or edit your files could press Yes or change the settings.
- **It can't control what AI companies do with your text.** It can only choose where to send it. Text that was sent can't be taken back, and deleting work here doesn't delete it there.
- **It can't tell if your work is private.** It warns about some passwords, card numbers, email addresses, phone numbers and key-like codes. It misses others, and it can't recognise names or health details. The window shows only the start of the text, so open the file it names if you're not sure.
- **It is an early version.** The window has been tried on one Mac and on Linux. Windows is not supported. If the window can't open, nothing is sent.
- **It relies on Ollama to say which models are local.** It can't check what Ollama itself does.
- **It can't guarantee that reviewers are right.**
- **It can't control other programs.** Anything that can open the shared folder can read or change the work in it.
- **The copy-paste prompt has none of these built-in limits.**

## Report a problem

Please don't post a security hole in public. Report it privately on GitHub: open the **Security** tab of this repository and choose **Report a vulnerability**, or use [this link](https://github.com/Drasta26/shared-brain/security/advisories/new).
