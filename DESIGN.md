# Design

**Idea:** a space dinosaur reads to you. The typing box is its speech bubble. Its mouth moves with each word, and a yellow mark sits behind that word in the bubble. The sky, dinosaurs and rocks are drawn as flat cut paper, like a printed picture book.

**Pinned by the owner:** kid friendly, outer space, dinosaurs, cool rocks, common example phrases. Change how they are drawn, not whether they are there.

**Scene:** a child and a parent sharing a tablet or laptop. Big targets, and the words are the largest thing on the page.

| Role | Value | Use |
|---|---|---|
| Sky | `#2036a8` | Page. Flat, no gradient. |
| Deep sky | `#182a87` | Far shapes, control tracks |
| Paper | `#ffffff` | Speech bubble, secondary buttons |
| Ink | `#141a3a` | Text on paper and on yellow |
| Voice yellow | `#ffd02e` | Only for the voice: the Read it button, the word being said or hummed, and the voice the T. rex carries |
| Listening coral | `#ff6b4a` | The microphone, and the ground |
| Dinosaur green | `#35c07d`, shade `#1f9a63` | The reader |
| Teal | `#4fc9d4`, shade `#2b9dab` | The small dinosaur and geodes |

- **Type:** Andika for words, labels and buttons. It is made for beginning readers, with handwriting shapes for `a` and `g` and clearly different `I`, `l` and `1`. Grandstander 800 for the page title only.
- **Word size:** 3 steps by length, so a single word is huge and a paragraph still fits.
- **Shape:** bubble 28px corners, buttons fully round. No shadows. Depth comes from overlapping flat shapes.
- **Icons:** drawn SVG, solid, 24px grid. Speed uses 1, 2 or 3 footprints so a child who cannot read yet can still choose.
- **Motion:** the jaw is the main moving part, and it only moves when a word is said or hummed. The wait for the voice adds 2 more: the T. rex walks and the dinosaur looks at what you touch. Buttons press in to 97%. With reduced motion on, the mouth stays open while reading instead of moving.
- **The wait:** the first visit downloads a big voice file, but only when Heart is the voice. Computers without a supported graphics card start on a browser voice and never see the wait unless someone picks Heart. It works like a mirror in an elevator: you can see it coming, and you have something of your own to do.
  - *See it coming.* The page says so before anyone taps. Then the little T. rex leaves the ground and carries the voice along a trail of footprints. Where it stands is the real share downloaded, with the time left. Never fake or smooth over the number.
  - *Something to do.* Until its voice arrives the dinosaur can only hum. It hums the sentence in the bubble, then any word a child taps, 1 beat for each vowel sound. The notes all fit together, so any order makes a tune.
  - *It ends on its own.* The hum fades and the reading starts. Return visits never see the trail. Once the voice is loaded, the dinosaur hums only if a reading takes longer than 2 seconds to start.
- **Phones:** the head looks over the top of the bubble. The buttons stay on screen when the text is long.

**Do not:** use emoji as pictures or icons, gradients or glows in the sky, floating or twinkling decoration, stacked white cards, yellow for anything except the voice, or flying reptiles (they are not dinosaurs).
