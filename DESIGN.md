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
| Voice yellow | `#ffd02e` | Only for the voice: the Read it button, the word being said, and the voice the T. rex carries |
| Listening coral | `#ff6b4a` | The microphone, and the ground |
| Dinosaur green | `#35c07d`, shade `#1f9a63` | The reader |
| Teal | `#4fc9d4`, shade `#2b9dab` | The small dinosaur and geodes |

- **Type:** Andika for words, labels and buttons. It is made for beginning readers, with handwriting shapes for `a` and `g` and clearly different `I`, `l` and `1`. Grandstander 800 for the page title only.
- **Word size:** 3 steps by length, so a single word is huge and a paragraph still fits.
- **Shape:** bubble 28px corners, buttons fully round. No shadows. Depth comes from overlapping flat shapes.
- **Icons:** drawn SVG, solid, 24px grid. Speed uses 1, 2 or 3 footprints so a child who cannot read yet can still choose.
- **Motion:** the jaw is the main moving part, and it only moves when a word is said. The wait for the voice adds 1 more: the T. rex walks. Buttons press in to 97%. With reduced motion on, the mouth stays open while reading instead of moving.
- **The wait:** the first visit downloads a big voice file, but only when Heart is the voice. Computers without a supported graphics card start on a browser voice and never see the wait unless someone picks Heart. The page says so before anyone taps. Then the little T. rex leaves the ground and carries the voice along a trail of footprints, while the best browser voice does the reading. Where it stands is the real share downloaded, with the time left. Never fake or smooth over the number.
  - *Nobody waits to be read to.* The browser voice reads from the first tap. Heart takes over on the next reading after it arrives, never in the middle of one. Only a browser with no voices of its own has to wait.
  - *Silent until it reads.* On 2026-12-26 the dinosaur hummed, lit words and moved its mouth during the wait. It seemed like broken reading, and the owner asked for it to go. Sound, lit words and the moving mouth mean the words are being read, and nothing else. Return visits never see the trail.
- **Phones:** the head looks over the top of the bubble. The buttons stay on screen when the text is long.

**Do not:** use emoji as pictures or icons, gradients or glows in the sky, floating or twinkling decoration, stacked white cards, yellow for anything except the voice, or flying reptiles (they are not dinosaurs).
