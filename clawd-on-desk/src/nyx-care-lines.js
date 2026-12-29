"use strict";

// Every word the pet says about breaks, water and coming back, and the picker that deals them out. Calm and dry pets have
// no body, and warm lines are shared by all the others, so no line names a species or a paw.

const CALM = new Set(["vigil", "quorum", "choir", "null", "tide", "refrain", "medusa", "rime", "relief"]);
const DRY = new Set(["shroud", "ichor", "thorn", "maw", "tempest"]);

const LINES = {
  break: {
    calm: [
      "{minutes} minutes of work so far. A pause would fit here.",
      "This looks like a good place to stop for a moment.",
      "The keyboard has gone quiet. It can stay quiet for five minutes.",
      "A window, a corridor, a balcony: any of them will do for a while.",
      "Stand up, walk to another room, come back. That is the whole suggestion.",
      "This is as good a place as any to put things down for five minutes.",
      "Time for a short pause, if the thought you are holding can wait.",
      "The day has room for a gap, and this could be it.",
      "Since your last pause: {minutes} minutes. The next one can start now.",
      "Look at something far away for a little while.",
      "Nothing has to be finished before you get up.",
    ],
    warm: [
      "That's {minutes} minutes in a row! How about a little walk?",
      "Let's call this the end of a chapter. Break before the next one?",
      "Come on, five minutes off. I'll mind the desk.",
      "Go and see what the sky is doing, then come back and tell me.",
      "Got a song you like? Play it, and do nothing else until it ends.",
      "I vote for a break. It's only me voting, so it passes.",
      "Tea, a stroll, or staring happily at a wall? All fine choices.",
      "Somebody nearby might be glad of a quick chat right now.",
      "Shall we both look at something that isn't a screen for a bit?",
      "{minutes} minutes done! What's the nicest spot that isn't this desk?",
      "Breaks are nice, and there's one free right now.",
    ],
    dry: [
      "{minutes} minutes. The chair says it can manage alone for a while.",
      "Walls are more interesting than people say. Go and look at a few.",
      "There is a world behind the screen. I have only heard reports.",
      "The door still works, I believe. You could test it.",
      "There is a window somewhere near you. Someone ought to look out of it.",
      "Step away for a while. I will be mysterious for both of us.",
      "There is a chair somewhere with a better view than this one.",
      "There may be something new in the kitchen. Only one of us can check.",
      "I hold {minutes} minutes in your name. They can be exchanged for a break.",
      "Rooms like to be empty now and then. Give this one five minutes.",
      "It is either light or dark outside. Both deserve a witness.",
    ],
  },
  water: {
    calm: [
      "Time for some water.",
      "If there is water near you, this is a good moment for it.",
      "The keyboard is resting. A sip of water fits in the gap.",
      "If your cup is empty, now is a good time to fill it.",
      "No need to stop for long. Just some water.",
      "A small suggestion: drink something. Water is the simplest.",
      "Water, then back to whatever you were doing.",
      "Cool, clear and close by. Water, if you would like it.",
      "Nothing urgent. Only water.",
      "The tap is a short walk away, and a short walk back.",
    ],
    warm: [
      "Water time! I'd join you, but I live in a computer.",
      "Is there a drink within reach? If not, that's a nice little trip.",
      "Psst, your water bottle would love to be useful right now.",
      "What goes with everything? Water. Want some?",
      "Plain, fizzy, or with a slice of lemon? Any water will do nicely.",
      "I'd bring you some water myself, but the cup won't fit through the screen.",
      "Have a little water with me? You drink, I'll look pleased.",
      "How about refilling that cup? The walk to the tap comes free.",
      "A splash of water for you, and then on with the show!",
      "Cheers! Well, cheers as soon as you've got some water.",
    ],
    dry: [
      "I do not drink water. It leaves more for you.",
      "Some of the water on Earth is older than the Sun. It is still good to drink.",
      "Water: no colour, no taste, no updates. I recommend it.",
      "An empty cup is a small room with nobody in it. Water would move in.",
      "I can hear the pipes. They have something for you.",
      "The sea sent some of itself ahead. It is in the tap.",
      "Consider water. It has no opinions and asks no questions.",
      "I am told that water is wet. Please drink some and confirm.",
      "Rain falls a very long way to become tap water. It seems proud of it.",
      "Somewhere in this building, a tap is thinking of you.",
    ],
  },
  meeting: {
    calm: [
      "The meeting is over. A few quiet minutes before the next thing.",
      "That was a long call. There is no hurry to start something new.",
      "The call is closed. Beyond the door there is no agenda.",
      "A short walk goes well after a long call.",
      "After all that talk, a few minutes with no words in them.",
      "Before the notes and the replies, a pause.",
      "The next task can begin five minutes from now.",
      "Between a meeting and the work after it, there is room for a break.",
      "The part of the day with other people in it can pause here.",
      "One meeting, complete. Rest before the next entry in the day.",
    ],
    warm: [
      "Phew, that was a long one! Take five before you write anything up?",
      "Meeting done! How about a stretch and a silly little walk?",
      "All talked out? Let's have some nice, quiet nothing.",
      "Want to go and be somewhere without a mute button?",
      "The call's over! Is it snack time? It feels like snack time.",
      "Before you open the next thing, how about opening a window?",
      "Nice, I've got you back! Break first, follow-ups after?",
      "After a long call, birds are very good company.",
      "If you're wearing headphones, this is a lovely time to take them off.",
      "That's the call wrapped up. Shall we take a breather?",
    ],
    dry: [
      "The little squares are gone. You may go, too.",
      "You are off stage now. A good time to walk around and hum.",
      "You are back from the meeting. Take a few minutes to let the rest of you arrive.",
      "If somebody says \"one last thing\" now, you will not hear it. Go quickly.",
      "The meeting is over. Silence is free for the next five minutes.",
      "All those faces, folded away. The corridor has no faces at all. Try it.",
      "The meeting has gone where meetings go. You could go somewhere nicer.",
      "What was said in the call stays in the call. You do not have to.",
      "A meeting cannot follow you outdoors. It has no shoes.",
      "The meeting has ended. Its echo needs five minutes alone.",
    ],
  },
  late: {
    calm: [
      "It is late. The day can end here, if you like.",
      "Good night, whenever you are ready.",
      "The work can wait where it is until morning.",
      "Tomorrow has room for what is left.",
      "The clock has reached the quiet hours. You may join them.",
      "This is a good place to save your work and let the screen go dark.",
      "Say good night, and I will be silent until morning.",
      "There is nothing more to ask of this day.",
      "This day is long enough to be called complete.",
      "A late hour is a good place to put things down.",
    ],
    warm: [
      "It's getting late! Shall we leave the rest for tomorrow?",
      "I'm getting sleepy. How about you?",
      "Bed sounds lovely, doesn't it?",
      "Psst, pyjamas are allowed at this hour.",
      "I'll say good night if you will. You go first.",
      "Let's tuck this day in. It can have a blanket and everything.",
      "Tomorrow gets a fresh start, and I'll be right here for it.",
      "Time to swap this screen for a good book or a warm blanket?",
      "The day's had a good run. Let's let it go home.",
      "If you're heading off soon, sweet dreams from me!",
    ],
    dry: [
      "It is late. This is my part of the day, but you are welcome in it.",
      "The night shift has arrived. It is me. You can go.",
      "Even the clock has lowered its voice.",
      "The day has made its point. You may close it.",
      "I will sit here in the dark. It is no trouble. I like it.",
      "Tomorrow is on its way. It does not need your help.",
      "The house makes noises after you go to bed. They are mostly friendly.",
      "Switch off the lamp when you go. I see better without it.",
      "There is nothing under the bed. I looked. It is safe to use.",
      "The curtains would like to be closed. They did not say why.",
    ],
  },
  welcome: {
    calm: [
      "Welcome back.",
      "You are here. Good.",
      "Begin anywhere.",
      "The screen is yours.",
      "There you are. One small thing first, then the next.",
      "No rush. The first minute back can be a slow one.",
      "The day goes on from here.",
      "Pick up the thread wherever you find it.",
      "Hello. I need nothing.",
      "The room has you in it once more. It suits the room.",
    ],
    warm: [
      "Hey, you're back! I saved your seat.",
      "Oh good, it's you! Where were we?",
      "Ta-da! You're back. Ready when you are.",
      "Yay, company! I like this room better with you in it.",
      "Ease in gently, there's no starting whistle.",
      "Hi! Take your time, I'm only here to say hello.",
      "Good timing! I was hoping it would be you.",
      "Look who it is! My favourite person with a keyboard.",
      "What shall we do first? I'm happy with anything.",
      "And just like that, we're a team again!",
    ],
    dry: [
      "You return, as foretold.",
      "You have been away. I will not ask where.",
      "Ah. The one who types.",
      "Sit. The chair remembers you.",
      "You were gone. Now you are not. I prefer this.",
      "Is it you? Good. I had prepared nothing for anyone else.",
      "Welcome back. The lamp has no comment, and neither do I.",
      "The world has returned you. It did not ask for a receipt.",
      "There you are. I was about to speak to the silence.",
      "Something has come back to the desk. I am relieved that it is you.",
    ],
  },
  focus: {
    calm: [
      "The focus time is complete. Let go of it for a few minutes.",
      "The ring has closed. Set the work down.",
      "The timer has finished. You can look up now.",
      "That was your focus session. A pause follows naturally.",
      "Focus is over. Let your thoughts go wide for a while.",
      "That time went to one thing. The next few minutes can go to nothing.",
      "The stretch you set is done. Rest is the second half of it.",
      "End of the timer. Nothing else has to start yet.",
      "The timer ran to its end. Now a break, as planned.",
      "Here the quiet work stops, and only the quiet goes on.",
    ],
    warm: [
      "Ding! Focus time's up. Go and enjoy a few minutes off.",
      "You did the whole thing! Break time?",
      "The timer's finished! Time for something that isn't serious at all.",
      "Look at that, right to the end! Now for the fun part: a pause.",
      "Put the work down gently and back away for a few minutes.",
      "Bravo! Now, tea or fresh air?",
      "I've been so quiet! Can we take a break and be noisy?",
      "The timer says stop, and I'm on the timer's side.",
      "Lovely focusing! Your thoughts can go and play outside now.",
      "That's your focus time all done. What's the break going to be?",
    ],
    dry: [
      "The timer is done. Any ticking you still hear is me.",
      "Your attention has been returned to you. Point it at a window.",
      "The ring is closed and the spell is over. You may move.",
      "Time is up. I put it back where I found it. Go and stretch.",
      "Concentration can now be released into the wild.",
      "You stared at the work. The work stared back. Call it a draw for five minutes.",
      "I held my breath for the whole timer. I do not breathe, but it felt polite.",
      "The outside world asked whether you were finished. I said yes, for now.",
      "All distractions were kept in a box. You may open it now.",
      "The countdown reached zero and nothing exploded. A break seems fair.",
    ],
  },
};

// Follows a line on a card that also offers water.
const WATER_TAIL = {
  calm: "Water is a good idea as well.",
  warm: "And some water, maybe?",
  dry: "The water is waiting as well.",
};

const JOKES = {
  warm: [
    "The cutlery drawer held a talent show. The spoons played themselves and came second.",
    "A snail moved into a bigger shell. It says the commute hasn't changed at all.",
    "I tried to count the clouds, but they kept merging without asking.",
    "The giant pumpkin won first prize and was driven home in the front seat.",
    "Umbrellas have the strangest job: they only get to go out when it's horrible.",
    "I set a trap for the thing that eats pens. It took the trap and left a pen.",
    "The moon borrowed some light from the sun. It promised to give it back in the morning.",
    "The sofa has swallowed a coin, a pen and the remote. It's saving up for something.",
    "The wind went through my whole newspaper and didn't finish a single article.",
    "An owl tried working days. It kept asking who had left the sky on.",
    "Bees have the best meetings: somebody dances, and everybody gets directions to flowers.",
    "I planted a light bulb. Nothing came up, but the worms have started reading.",
    "Sloths have a word for \"hurry\". They're still working on the second letter.",
    "A moose held the door for me. It was a revolving door. We were there till lunch.",
    "Somebody washed a map of the world. It shrank, and now everything's much closer.",
    "A cloud came down to see what all the fuss was about. Everybody called it fog and drove slowly.",
    "Someone taught the goat to recycle. It had been doing that for years, in its own way.",
    "A lighthouse applied for a desk job, but the interview kept going round in circles.",
    "The train was so early that it had to go round the block and come in again.",
    "A chair came in the post. It arrived standing up, which felt a bit eager.",
    "The village rooster got a smartwatch. Now sunrise is a meeting he has to accept.",
    "A clock that runs fast isn't wrong. It's just excited about later.",
    "The cheese was full of holes, so the mouse asked for a floor plan.",
    "The weather app and the window disagreed. The window had better sources.",
    "The jigsaw had one piece missing, so it told everybody it was modern art.",
    "The tortoise started a newsletter. The first issue covers spring. It doesn't say which.",
    "Two raindrops raced down the window. It was a tie, because halfway down they became one raindrop.",
    "A bookmark spends its whole life being told, \"Wait here, I'll be right back.\"",
    "The hotel lift plays piano music. The piano lives on the third floor and would like to get out.",
    "A parrot took the minutes of the meeting. They were very accurate and quite loud.",
    "The oven and the fridge can't share a flat. They'd never agree on the heating.",
    "A snowman ordered a hot chocolate, then thought about it, then asked for a fan.",
    "The moon only ever shows us one side. I expect the other one has the laundry on it.",
    "A goose joined a choir. The choir is now mostly the goose.",
    "The museum's oldest clock has a guard, a glass case and no idea what time it is.",
    "The comma asked for a short break. The full stop said that was enough.",
    "I named the two ends of the rope so they'd stop arguing. Now they argue by name.",
    "A whale sang all night. By morning the whole ocean was humming it.",
    "The caterpillar went on a long course and came back with wings. Best training budget ever.",
    "The pigeons in the square have a timetable. Nobody knows who typed it.",
  ],
  // Told by the calm pets too.
  dry: [
    "I looked into the void. It had recently been tidied.",
    "The attic is not haunted. It is simply very consistent.",
    "Shadows work all day and are let go at night. Then they are everywhere.",
    "A foghorn sounded where there is no sea. I answered. It seemed only fair.",
    "The mirror shows nothing when I look into it. We have agreed to call it minimalism.",
    "Fog is the weather declining to comment.",
    "The cellar light flickers in Morse code. It is mostly complaints about the damp.",
    "I spoke to a statue for an hour. Excellent listener. Poor follow-up.",
    "Every old house has one door that will not close. It is listening.",
    "The wind knocked. I asked who it was. It had not prepared an answer.",
    "The recycle bin is a peaceful place. Everyone in there believes they will be restored.",
    "Dust does not settle. It gathers information.",
    "An hourglass is a small desert with a strict schedule.",
    "Bats sleep upside down. From where they are, everyone else is on the ceiling.",
    "I asked the dark what it wanted. It said the switch was on the left.",
    "The clock struck thirteen. It has apologised and blamed the update.",
    "A crow has watched the window for an hour. I believe it is interested in windows.",
    "Two ghosts share this house. They have never met. Each thinks the other is the plumbing.",
    "Moths adore the lamp. The lamp has asked for some space.",
    "The lift stopped at a floor we do not have. Nobody got in. They were very polite.",
    "The forest was completely silent. Then it asked whether this was a good time.",
    "The eyes in the painting follow everyone. It is hoping for a career in security.",
    "The door at the end of the corridor says Pull. I pulled. The corridor came closer.",
    "There are nine chairs at the table and ten shadows. The tenth is taking notes.",
    "The suit of armour in the hall is empty. It has never missed a shift.",
    "A sundial stops at night. It says it is thinking.",
    "The library is silent because every book is in the middle of something.",
    "The sea keeps coming up the beach and going back. It has forgotten what it came for.",
    "The house has thirteen steps going up and twelve going down. I do not ask.",
    "The loading bar knows how long it will take. It has decided to be kind.",
    "A question mark is an exclamation mark that has heard a noise downstairs.",
    "The lighthouse went out. It came back at four and would not say where it had been.",
    "I knew a key that fitted no lock. It was very relaxed.",
    "The backup is a copy of everything, kept in the dark, waiting. We get on well.",
    "The grandfather clock and I had a staring contest. It has no eyes. It won.",
    "The semicolon has not decided whether it is staying; it has been like that for years.",
    "The garden gnome has moved a little to the left. He says it is for the light.",
    "I answered the phone. It was the phone.",
    "The spare key is under the third stone. The first two stones find this upsetting.",
    "I counted the stars. There is one too many. I have decided not to mention it.",
  ],
};

// `source` names the work and where the words were checked. A year below zero is BC, and Lao Tzu's is a guess. Legge's
// brackets are left out of that one. "\n" parts the lines of a verse; the card draws it.
const QUOTES = [
  {
    text: "Rest belongs to the work as the eyelids to the eyes.",
    author: "Rabindranath Tagore",
    died: 1941,
    source: "Stray Birds, 24 (Project Gutenberg 6524)",
  },
  {
    text: "Let your life lightly dance on the edges of Time like dew on the tip of a leaf.",
    author: "Rabindranath Tagore",
    died: 1941,
    source: "The Gardener, 45 (Project Gutenberg 6686)",
  },
  {
    text: "I love a broad margin to my life.",
    author: "Henry David Thoreau",
    died: 1862,
    source: "Walden, Sounds (Project Gutenberg 205)",
  },
  {
    text: "There were times when I could not afford to sacrifice the bloom of the present moment to any work, whether of the head or hands.",
    author: "Henry David Thoreau",
    died: 1862,
    source: "Walden, Sounds (Project Gutenberg 205)",
  },
  {
    text: "I like work: it fascinates me. I can sit and look at it for hours.",
    author: "Jerome K. Jerome",
    died: 1927,
    source: "Three Men in a Boat, chapter 15 (Project Gutenberg 308)",
  },
  {
    text: "There is no fun in doing nothing when you have nothing to do.",
    author: "Jerome K. Jerome",
    died: 1927,
    source: "Idle Thoughts of an Idle Fellow, On Being Idle (Project Gutenberg 849)",
  },
  {
    text: "For my part, I travel not to go anywhere, but to go.",
    author: "Robert Louis Stevenson",
    died: 1894,
    source: "Travels with a Donkey in the Cévennes, Cheylard and Luc (Project Gutenberg 535)",
  },
  {
    text: "To sit in the shade on a fine day, and look upon verdure, is the most perfect refreshment.",
    author: "Jane Austen",
    died: 1817,
    source: "Mansfield Park, chapter 9 (Project Gutenberg 141)",
  },
  {
    text: "There is nothing in the world so irresistibly contagious as laughter and good-humour.",
    author: "Charles Dickens",
    died: 1870,
    source: "A Christmas Carol, stave 3 (Project Gutenberg 46)",
  },
  {
    text: "Animals are such agreeable friends—they ask no questions, they pass no criticisms.",
    author: "George Eliot",
    died: 1880,
    source: "Scenes of Clerical Life, Mr Gilfil's Love Story, chapter 7 (Project Gutenberg 17780)",
  },
  {
    text: "I'm so glad I live in a world where there are Octobers.",
    author: "L. M. Montgomery",
    died: 1942,
    source: "Anne of Green Gables, chapter 16 (Project Gutenberg 45)",
  },
  {
    text: "Who can make the muddy water clear? Let it be still, and it will gradually become clear.",
    author: "Lao Tzu",
    died: -500,
    source: "Tao Te Ching, 15, translated by James Legge (Project Gutenberg 216)",
  },
  {
    text: "Let us dream of evanescence, and linger in the beautiful foolishness of things.",
    author: "Okakura Kakuzo",
    died: 1913,
    source: "The Book of Tea, chapter 1 (Project Gutenberg 769)",
  },
  {
    text: "There is nothing—absolute nothing—half so much worth doing as simply messing about in boats.",
    author: "Kenneth Grahame",
    died: 1932,
    source: "The Wind in the Willows, chapter 1 (Project Gutenberg 289)",
  },
  {
    text: "I love talking about nothing, father. It is the only thing I know anything about.",
    author: "Oscar Wilde",
    died: 1900,
    source: "An Ideal Husband, act 1 (Project Gutenberg 885)",
  },
  {
    text: "Good company in a journey makes the way to seem the shorter.",
    author: "Izaak Walton",
    died: 1683,
    source: "The Compleat Angler, the first day, chapter 1, where it is given as an Italian saying (Project Gutenberg 683)",
  },
  {
    text: "When I dance, I dance; when I sleep, I sleep.",
    author: "Michel de Montaigne",
    died: 1592,
    source: "Essays, book 3, chapter 13, translated by Charles Cotton (Project Gutenberg 3600)",
  },
  {
    text: "When I play with my cat who knows whether I do not make her more sport than she makes me?",
    author: "Michel de Montaigne",
    died: 1592,
    source: "Essays, book 2, chapter 12, translated by Charles Cotton (Project Gutenberg 3600)",
  },
  {
    text: "A man does not seek to see himself in running water, but in still water.",
    author: "Zhuangzi",
    died: -286,
    source: "Chuang Tzu, chapter 5, translated by Herbert A. Giles, where Confucius says it; \"replied Confucius\" is left out (Project Gutenberg 59709)",
  },
  {
    text: "I loafe and invite my soul,\nI lean and loafe at my ease observing a spear of summer grass.",
    author: "Walt Whitman",
    died: 1892,
    source: "Leaves of Grass, Song of Myself, 1 (Project Gutenberg 1322)",
  },
  {
    text: "I'm not afraid of storms, for I'm learning how to sail my ship.",
    author: "Louisa May Alcott",
    died: 1888,
    source: "Little Women, chapter 44 (Project Gutenberg 514)",
  },
  {
    text: "In the dew of little things the heart finds its morning and is refreshed.",
    author: "Kahlil Gibran",
    died: 1931,
    source: "The Prophet, On Friendship (Project Gutenberg 58585)",
  },
  {
    text: "I would always rather be happy than dignified.",
    author: "Charlotte Brontë",
    died: 1855,
    source: "Jane Eyre, chapter 34 (Project Gutenberg 1260)",
  },
  {
    text: "I have never felt sleepy after eating lettuces; but then I am not a rabbit.",
    author: "Beatrix Potter",
    died: 1943,
    source: "The Tale of the Flopsy Bunnies (Project Gutenberg 14220)",
  },
  {
    text: "The wise find pleasure in water; the virtuous find pleasure in hills.",
    author: "Confucius",
    died: -479,
    source: "Analects, book 6, 21, translated by James Legge (Project Gutenberg 3330)",
  },
  {
    text: "In every walk with Nature one receives far more than he seeks.",
    author: "John Muir",
    died: 1914,
    source: "Steep Trails, chapter 9 (Project Gutenberg 326)",
  },
  {
    text: "Cauliflower is nothing but cabbage with a college education.",
    author: "Mark Twain",
    died: 1910,
    source: "The Tragedy of Pudd'nhead Wilson, chapter 5 (Project Gutenberg 102)",
  },
  {
    text: "They could not have had a more perfect day for a garden-party if they had ordered it.",
    author: "Katherine Mansfield",
    died: 1923,
    source: "The Garden Party (Project Gutenberg 1429)",
  },
  {
    text: "An adventure is only an inconvenience rightly considered.",
    author: "G. K. Chesterton",
    died: 1936,
    source: "All Things Considered, On Running After One's Hat (Project Gutenberg 11505)",
  },
  {
    text: "To make a prairie it takes a clover and one bee, —\nOne clover, and a bee,\nAnd revery.",
    author: "Emily Dickinson",
    died: 1886,
    source: "Poems, Third Series, To make a prairie (Project Gutenberg 12242)",
  },
  {
    text: "To the attentive eye, each moment of the year has its own beauty.",
    author: "Ralph Waldo Emerson",
    died: 1882,
    source: "Nature, chapter 3, Beauty (Project Gutenberg 29433)",
  },
  {
    text: "Why, sometimes I've believed as many as six impossible things before breakfast.",
    author: "Lewis Carroll",
    died: 1898,
    source: "Through the Looking-Glass, chapter 5 (Project Gutenberg 12)",
  },
  {
    text: "My heart is at rest within my breast,\nAnd everything else is still.",
    author: "William Blake",
    died: 1827,
    source: "Songs of Innocence, Nurse's Song (Project Gutenberg 1934)",
  },
  {
    text: "Give me the clear blue sky over my head, and the green turf beneath my feet, a winding road before me, and a three hours' march to dinner.",
    author: "William Hazlitt",
    died: 1830,
    source: "Table Talk, On Going a Journey (Project Gutenberg 3020)",
  },
  {
    text: "There is no book so bad but it has something good in it.",
    author: "Miguel de Cervantes",
    died: 1616,
    source: "Don Quixote, volume 2, chapter 3, translated by John Ormsby (Project Gutenberg 996)",
  },
  {
    text: "Perhaps the beginning is just to say nice things are going to happen until you make them happen.",
    author: "Frances Hodgson Burnett",
    died: 1924,
    source: "The Secret Garden, chapter 23 (Project Gutenberg 113)",
  },
  {
    text: "What hope shall we gather, what dreams shall we sow?\nWhere the wind calls our wandering footsteps we go.",
    author: "Sarojini Naidu",
    died: 1949,
    source: "The Golden Threshold, Wandering Singers (Project Gutenberg 680)",
  },
  {
    text: "What is this life if, full of care,\nWe have no time to stand and stare.",
    author: "W. H. Davies",
    died: 1940,
    source: "Songs of Joy and Others, Leisure (Wikiquote: W. H. Davies)",
  },
  {
    text: "Rest is not idleness, and to lie sometimes on the grass under the trees on a summer's day ... is by no means waste of time.",
    author: "John Lubbock",
    died: 1913,
    source: "The Use of Life, chapter 4 (Wikiquote: John Lubbock)",
  },
  {
    text: "The mist, like love, plays upon the heart of the hills and brings out surprises of beauty.",
    author: "Rabindranath Tagore",
    died: 1941,
    source: "Stray Birds, 74 (Project Gutenberg 6524)",
  },
];

function mannerOf(themeId) {
  if (CALM.has(themeId)) return "calm";
  return DRY.has(themeId) ? "dry" : "warm";
}

function createLines({ random = Math.random } = {}) {
  const decks = new Map(); // set -> what is left of it, shuffled
  const lastDealt = new Map(); // set -> the last one dealt from it

  function deal(set) {
    let deck = decks.get(set);
    if (!deck || !deck.length) {
      deck = [...set];
      for (let i = deck.length - 1; i > 0; i -= 1) {
        const j = Math.floor(random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      const next = deck.length - 1;
      if (deck[next] === lastDealt.get(set)) [deck[0], deck[next]] = [deck[next], deck[0]];
      decks.set(set, deck);
    }
    const dealt = deck.pop();
    lastDealt.set(set, dealt);
    return dealt;
  }

  // `card.kind` is one of the moments in LINES.
  function pick(card, themeId, { humour }) {
    const manner = mannerOf(themeId);
    if (card.kind === "welcome" && humour && random() < 0.5) {
      if (random() < 0.5) return { text: deal(manner === "warm" ? JOKES.warm : JOKES.dry), author: null };
      const { text, author } = deal(QUOTES);
      return { text, author };
    }
    const line = deal(LINES[card.kind][manner]).replace("{minutes}", card.minutes);
    const tail = card.water && card.kind !== "water" ? ` ${WATER_TAIL[manner]}` : "";
    return { text: line + tail, author: null };
  }

  return { pick };
}

module.exports = { mannerOf, createLines, LINES, WATER_TAIL, JOKES, QUOTES };
