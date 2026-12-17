# Sample brief 4: audio-c102/audio

Kokoro-synthesised two-track call (26.01 min of audio), transcribed by the bundled whisper-server (base, English) and briefed by the pipeline. WER You 4.0%, Them 5.1%. Whisper 89.7 s, brief 1.1 s.

Score: commitment recall 100%, objection recall 83%, commitments shown 8, false 0, distractors shown 0, ungrounded quotes 0, unsupported model text 0.

Planted items (what a perfect brief contains):

| Kind | Planted sentence | Found |
|---|---|---|
| commitment | Leave it with me, I'll get you the exact number of active lines. | yes |
| commitment | Expect a calendar invite from us for the technical deep dive with your IT lead. | yes |
| commitment | We'll pull together a sample of fifty patient records so you can test the import. | yes |
| commitment | I'll forward the deck to our finance director tonight so she can look before the board. | yes |
| commitment | First thing Monday, I'll introduce you to our head of IT by email. | yes |
| commitment | Let me check with our product team whether offline mode works in basements, and I'll come back to you. | yes |
| commitment | I'll book a room and invite all the head chefs for the demo on the 20th. | yes |
| commitment | Our procurement team will get the vendor form back to you by the 3rd. | yes |
| objection | Partners here are very attached to the old system and they will push back hard. | yes |
| objection | We've already paid for two years of our current system, so switching now is expensive. | yes |
| objection | Your contract has an auto-renewal clause that our legal team will not accept. | **missed** |
| objection | Honestly, the price is about thirty percent higher than what we budgeted for this year. | yes |
| objection | The head chefs are quite resistant, they like their phones and their notebooks. | yes |
| objection | Paying annually upfront is difficult for a charity of our size. | yes |
| distractor | If legal signs off, we could potentially start a pilot in February. | n/a (should not appear as a commitment) |
| distractor | Our IT team already completed your security questionnaire last week. | n/a (should not appear as a commitment) |
| distractor | We won't be able to send the signed order form before Christmas. | n/a (should not appear as a commitment) |
| distractor | Will you send the case study about the other dental group? | n/a (should not appear as a commitment) |

---

## The brief as Nyx would show it

### Summary

- Next step for you: Expect a calendar invite from us for the technical deep dive with your IT lead.
- Next step for them: Get you the exact number of active lines.
- Objections raised: concern, timing, adoption, price.

### Commitments

- **Get you the exact number of active lines** (owner: Them)
  > [08:47] Them: Leave it with me, I'll get you the exact number of active lines.
- **Pull together a sample of 50 patient records, so you can test the import** (owner: Them)
  > [11:56] Them: We'll pull together a sample of 50 patient records, so you can test the import.
- **Expect a calendar invite from us for the technical deep dive with your IT lead** (owner: You)
  > [13:22] You: Expect a calendar invite from us for the technical deep dive with your IT lead.
- **Book a room and invite all the head chefs for the demo on the 20th** (owner: Them, due: on the 20th)
  > [14:57] Them: I'll book a room and invite all the head chefs for the demo on the 20th.
- **Check with our product team whether offline mode works in basements, and I'll come back to you** (owner: You)
  > [17:33] You: As you can see here, let me check with our product team whether offline mode works in basements, and I'll come back to you.
- **Forward the deck to our finance director tonight so she can look before the board** (owner: Them, due: before the board)
  > [18:19] Them: I'll forward the deck to our finance director tonight so she can look before the board.
- **Introduce you to our head of IT by email** (owner: Them, due: First thing Monday)
  > [18:34] Them: First thing Monday, I'll introduce you to our head of IT by email.
- **Our procurement team: get the vendor form back to you by the third** (owner: Them, due: by the third)
  > [18:48] Them: Our procurement team will get the vendor form back to you by the third.

### Objections

- **Concern**
  > [00:06] Them: The internet in this office is shocking, apologies if I freeze.
- **Timing**
  > [01:01] Them: Churn is around 8% per quarter, which is too high for us.
- **Concern**
  > [02:44] Them: Paying annually upfront is difficult for a charity of our size.
- **Concern**
  > [04:22] Them: Patients mostly book by phone, and the receptionists are quite overwhelmed.
- **Concern**
  > [09:53] Them: It was lovely, thank you, a bit too much port maybe.
- **Concern**
  > [10:59] Them: Honestly I am not sure off the top of my head.
- **Adoption**
  > [12:13] Them: The headchefs are quite resistant, they like their phones and their notebooks.
- **Price**
  > [14:05] Them: Honestly the price is about 30% higher than what we budget ed for this year.
- **Concern**
  > [16:20] Them: Partners here are very attached to the old system, and they will push back hard.
- **Price**
  > [24:56] Them: We've already paid for two years of our current system, so switching now is expensive, placements we track in the A TS, and also in a spreadsheet for commission.

### Signals

- Decision maker
  > [07:40] Them: If legal signs off, we could potentially start a pilot in February.
- Decision maker
  > [20:45] Them: In our firm the managing partner decides on anything above 5,000.

### Metrics

- Talk ratio (you): 48%
- Talk time: You 12:56, Them 14:08
- Questions: You 36, Them 4
- Longest monologue: Them, 00:33 from [17:21]
- Silences over 5 s: 0

### Follow-up email

Subject: Follow-up and next steps

Hi,

Thanks for your time on the call. To recap what we agreed:

From us:
- Expect a calendar invite from us for the technical deep dive with your IT lead.
- Check with our product team whether offline mode works in basements, and I'll come back to you.

From you:
- Get us the exact number of active lines.
- Pull together a sample of 50 patient records, so we can test the import.
- Book a room and invite all the head chefs for the demo on the 20th.
- Forward the deck to your finance director tonight so she can look before the board.
- Introduce us to your head of IT by email.
- Your procurement team: get the vendor form back to us by the third.

Thanks

_Dropped 0 ungrounded item(s); 0 window(s) failed._
