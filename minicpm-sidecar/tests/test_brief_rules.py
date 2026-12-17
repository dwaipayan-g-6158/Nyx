"""Rule-based candidate selection for call briefs (recall in code, not in the 1B model)."""

from __future__ import annotations

from gateway.brief_rules import (
    action_text,
    build_email,
    is_commitment,
    commitment_candidates,
    find_due,
    objection_candidates,
    objection_topic,
    safe_subject,
    split_sentences,
    unsupported_facts,
)
from gateway.transcribe_long import Segment


def turn(speaker: str, text: str, start: int = 0) -> Segment:
    return Segment(speaker, start, start + 5000, text)


def test_split_sentences_keeps_words_verbatim():
    assert split_sentences("Right. I'll send it by Friday! Okay?") == ["Right.", "I'll send it by Friday!", "Okay?"]
    assert split_sentences("no punctuation at all here") == ["no punctuation at all here"]


def test_commitments_need_a_first_person_promise_and_an_action():
    t = [
        turn("You", "Thanks for that. I'll send over the pricing proposal by Friday.", 0),
        turn("Them", "We will get you the data export by the end of the week.", 6000),
        turn("You", "Let me check with legal and come back to you.", 12000),
        turn("Them", "Priya on my side will draft the rollout plan.", 18000),
    ]
    cands = commitment_candidates(t)
    assert [c.quote for c in cands] == [
        "I'll send over the pricing proposal by Friday.",
        "We will get you the data export by the end of the week.",
        "Let me check with legal and come back to you.",
        "Priya on my side will draft the rollout plan.",
    ]
    assert [c.speaker for c in cands] == ["You", "Them", "You", "Them"]
    assert cands[0].due == "by Friday" and cands[1].due == "by the end of the week" and cands[2].due == ""


def test_distractors_are_not_commitment_candidates():
    t = [turn("You", s) for s in (
        "I won't be able to send the contract by Friday.",
        "We're not going to decide before the new year.",
        "If the budget frees up, we might look at this again in spring.",
        "Maybe we could think about a pilot later in the year.",
        "I sent the brochure to your colleague last week.",
        "Could you send me the list of sites by Friday?",
        "I'm going to grab a coffee after this call.",
        "I'll be on holiday most of next week.",
        "We should catch up sometime.",
        "We can configure the approval chain however you need.",
    )]
    assert commitment_candidates([turn("You", "I can get you a reference customer by the fifteenth.")])
    assert commitment_candidates(t) == []


def test_more_promise_forms():
    yes = [
        "You'll have the revised quote in your inbox first thing tomorrow.",
        "Sanjay will check whether our firewall allows outbound webhooks.",
        "The pilot licences for your three stores will be switched on Monday morning.",
        "Okay so that uh Tomorrow afternoon, I'll send you a short summary.",
    ]
    no = [
        "You'll see the dashboard on the left.",
        "Monday will be busy for us.",
        "The new version will be released at some point.",
        "If it helps, maybe we could send something.",
    ]
    assert [is_commitment(s) for s in yes] == [True] * 4
    assert [is_commitment(s) for s in no] == [False] * 4
    assert action_text("Sanjay will check the firewall.") == "Sanjay: check the firewall"


def test_more_pushback_forms():
    for s in ("We can't have guest data leaving our network, so the cloud-only option is tricky.",
              "The minimum of fifty seats doesn't make sense for us.",
              "Our night managers have pushed back hard on any new tool.",
              "That's about thirty percent more than we budgeted for."):
        assert objection_candidates([turn("Them", s)]), s


def test_find_due():
    assert find_due("I'll call you first thing tomorrow morning.") == "first thing tomorrow morning"
    assert find_due("We'll confirm within two working days.") == "within two working days"
    assert find_due("Expect it from us on the 14th.") == "on the 14th"
    assert find_due("I'll send the deck before the steering meeting.") == "before the steering meeting"
    assert find_due("I'll send the deck.") == ""
    assert find_due("Let me share the slides this afternoon.") == "this afternoon"


def test_objections_come_from_them_and_get_a_topic():
    t = [
        turn("Them", "Honestly the price is a lot higher than we expected. Anyway, go on.", 0),
        turn("You", "I'm worried the price is too high for you.", 6000),
        turn("Them", "I'm concerned about storing data outside the UK.", 12000),
        turn("Them", "We run payroll on the 25th.", 18000),
    ]
    cands = objection_candidates(t)
    assert [c.quote for c in cands] == [
        "Honestly the price is a lot higher than we expected.",
        "I'm concerned about storing data outside the UK.",
    ]
    assert objection_topic(cands[0].quote) == "Price"
    assert objection_topic(cands[1].quote) == "Security and data"


def test_action_text_drops_the_subject_and_modal():
    assert action_text("I'll send over the pricing proposal by Friday.") == "Send over the pricing proposal by Friday"
    assert action_text("Let me check with legal and come back to you.") == "Check with legal and come back to you"
    assert action_text("Priya on my side will draft the rollout plan.") == "Priya on my side: draft the rollout plan"


def test_unsupported_facts_flags_numbers_dates_and_names_missing_from_sources():
    src = ["I'll send the pricing proposal by Friday."]
    assert unsupported_facts("Pricing proposal by Friday", src) == set()
    assert unsupported_facts("Pricing proposal by Monday", src) == {"monday"}
    assert unsupported_facts("Send 3 decks to Priya", src) == {"3", "priya"}


def test_safe_subject_falls_back_when_the_model_invents():
    src = ["I'll send the pricing proposal by Friday."]
    assert safe_subject("Pricing proposal by Friday", src) == "Pricing proposal by Friday"
    assert safe_subject("Pricing proposal by 14 March", src) == "Follow-up and next steps"
    assert safe_subject("", src) == "Follow-up and next steps"
    assert safe_subject("x" * 200, src) == "Follow-up and next steps"
    # Every word must come from the quotes: no invented claims such as "approved".
    legal = ["Let me confirm the discount with legal by Friday."]
    assert safe_subject("Approved discount and legal review", legal) == "Follow-up and next steps"
    assert safe_subject("Follow-up: discount with legal", legal) == "Follow-up: discount with legal"
    assert safe_subject("Discount, legal, &", legal) == "Follow-up and next steps"


def test_email_is_built_only_from_grounded_commitments():
    mine = [("Send over the pricing proposal by Friday", "You")]
    theirs = [("Forward the proposal to our finance director by Monday", "Them")]
    email = build_email("Pricing proposal by Friday", mine + theirs)
    assert email.startswith("Subject: Pricing proposal by Friday\n")
    assert "- Send over the pricing proposal by Friday." in email
    assert "- Forward the proposal to your finance director by Monday." in email
    assert email.rstrip().endswith("Thanks")
    assert unsupported_facts(email, ["I'll send over the pricing proposal by Friday.",
                                     "I'll forward the proposal to our finance director by Monday."]) == set()
    assert build_email("x", []) == ""
    flipped = build_email("s", [("Pull together a sample so you can test the import", "Them"),
                                ("You'll get the endpoints from our developer", "Them")])
    assert "- Pull together a sample so we can test the import." in flipped
    assert "- We'll get the endpoints from your developer." in flipped
