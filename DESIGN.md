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
| Voice yellow | `#ffd02e` | Only for reading aloud: the Read it button and the word being said |
| Listening coral | `#ff6b4a` | The microphone, and the ground |
| Dinosaur green | `#35c07d`, shade `#1f9a63` | The reader |
| Teal | `#4fc9d4`, shade `#2b9dab` | The small dinosaur and geodes |

- **Type:** Andika for words, labels and buttons. It is made for beginning readers, with handwriting shapes for `a` and `g` and clearly different `I`, `l` and `1`. Grandstander 800 for the page title only.
- **Word size:** 3 steps by length, so a single word is huge and a paragraph still fits.
- **Shape:** bubble 28px corners, buttons fully round. No shadows. Depth comes from overlapping flat shapes.
- **Icons:** drawn SVG, solid, 24px grid. Speed uses 1, 2 or 3 footprints so a child who cannot read yet can still choose.
- **Motion:** the jaw is the one moving part, and it only moves when a word is said. Buttons press in to 97%. With reduced motion on, the mouth stays open while reading instead of moving.
- **Phones:** the head looks over the top of the bubble. The buttons stay on screen when the text is long.

**Do not:** use emoji as pictures or icons, gradients or glows in the sky, floating or twinkling decoration, stacked white cards, yellow for anything except reading aloud, or flying reptiles (they are not dinosaurs).
