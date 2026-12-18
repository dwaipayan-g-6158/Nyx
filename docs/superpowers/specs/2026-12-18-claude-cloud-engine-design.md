# Claude as the first-choice engine (design)

Status: approved by the owner on 2026-12-18 ("go ahead" on the design below); the calls listed under "My calls" were made afterwards and are not yet seen by the owner. Plan: `docs/superpowers/plans/2026-12-18-claude-cloud-engine.md`.

## Intent

The owner wants Nyx to answer with Claude when they add an Anthropic API key in Settings and pick a model, and to fall back to the local 1B model whenever Claude cannot answer. Why: better and faster answers while online, with the local model as the safety net. Nyx stays local-first: Claude is opt-in, and the local model keeps running.

## Goals

- Settings > AI Engine gets a Claude group: key field, Connect, model picker, on/off switch, Remove key, status line, and a plain disclosure of what is sent.
- With Claude on and healthy, replies in the new chat window (typed and voice) use Claude. Otherwise they use the local model, with no user action.
- The chat header shows which engine answered, so a fallback is never silent.
- The key is stored encrypted on this PC and is never readable again from the UI.

## Non-goals and anti-goals

- No Claude-only mode. The local model still downloads, loads and runs; the chat window still waits for it as today.
- Always local: call briefs (call transcripts), classification, palette commands (they are classified through a silent request), and pet narration (it carries what the owner's coding agents are doing and fires often). Any request marked `silent` stays local.
- Always local: the classic chat window. It has no engine chip and no way to carry the gateway token (see Constraints), so it keeps using the local model.
- No tools, vision or prompt caching for Claude in this version.
- Anti-goal: anything leaving the PC without the owner having switched Claude on, or without the chat header and Settings > Privacy saying so.

## Constraints

- All chat traffic goes through the gateway's `/api/chat`, so Claude plugs in there; the renderers keep calling it the same way.
- The gateway has CORS open to every origin and the chat window sends `Origin: null` (it is loaded from a file), which a sandboxed iframe on any website also sends. An Origin check cannot tell them apart, so the host gives the gateway a random secret at start (`NYX_GATEWAY_TOKEN`). Claude is used, and cloud config can be changed, only by requests that carry it in `X-Nyx-Token`. Anything else is answered locally (chat) or refused with 403 (config).
- The host strips proxy environment variables from the gateway. The host resolves the system proxy for `api.anthropic.com` and hands it over explicitly. Proxies that need NTLM or Kerberos login will not work.
- Current Claude models reject sampling parameters and budget_tokens, so Claude requests send none. Persona comes from the system prompt only; the LoRA adapter does not apply.
- History sent to Claude is text only; thinking blocks are never replayed, so the history-editing check of newer models does not apply.
- The gateway uses the official `anthropic` SDK (the only new dependency) and imports it lazily, so a bundling miss cannot stop the gateway or local chat.

## Approaches considered

1. Route inside the gateway (chosen). One place for chat, fallback to llama-server in the same process, same SSE events, small renderer change. Cost: the key lives in the gateway's memory, handed over by the host.
2. Route in the Electron host with its network stack (system proxy and PAC for free, key never in Python). Rejected: the renderers call the gateway directly, so the host would have to re-implement the streaming endpoint.
3. Call Anthropic from the chat renderer. Rejected: the key would sit in a web context, and the fallback logic would sit in the UI.

## Decisions

Owner's (approved): Claude first when on and healthy; fall back to local on no network, bad key, rate limit or overload; a failure partway keeps the partial text, shows an error, and the next message tries Claude again; the header shows the engine; the model picker lists the models the key can use, with a built-in list as fallback; Privacy text and "who are you" updated; recalled memories and attached documents are sent to Claude (the owner did not answer this question separately; "go ahead" was taken as yes), with a disclosure in Settings.

My calls (change on request):
- "No first word within 10 s" became "no response started within 10 s" (the stream's first event). A hard question on a big model can think silently for longer than 10 s, and that must not count as Claude being down. A failure after the response starts but before any text still falls back, with a second `engine` event telling the header.
- Default model Sonnet 5.5 (the Claude API guidance says Opus 5.5 unless the user names another; Sonnet is cheaper and quicker for chat). A model outside the four known ones (picked from the key's own list) gets no effort or thinking settings.
- Claude replies get their own token ceiling (4096, or 8192 with the thinking toggle), not the local 512 to 768, because thinking counts against it. Reply length is steered by the persona prompt. Effort is low, or high with the thinking toggle on (summarized thinking shown).
- After a failure before the response starts, Claude is skipped for 30 s so an offline laptop does not wait 10 s per message. A rejected key, a missing model or a billing error stays off until the owner reconnects or re-tests.
- A Claude refusal before any text falls back to the local model for that message only. I did not enable Anthropic's server-side refusal fallback: the local model is the fallback.
- Narration, palette commands, call briefs, classification and the classic window stay local (see non-goals).
- Key stored in its own encrypted file (`nyx-cloud.dat`), not in the settings file. Connect tests the key first and stores it only if the test passes.

## Never validated until the owner tries it

A real key against the packaged installer; a corporate proxy with NTLM/Kerberos; the Claude persona next to the 1B persona's tone; the tool and reminder commands Nyx parses from model text, written for the 1B model; a gateway attached after a crash with a different token (Settings shows the Claude status as unavailable until Nyx restarts).
