# How it works

How playwright-a11y-interactions puts each control into a state and measures it. The decisions behind each point, and the options turned down, are in [`decisions/`](decisions/).

- **Real states.** Hover moves the real pointer over each control, and focus presses Tab through the page and then Shift+Tab back up it, so `:hover`, `:focus-visible` and any script that reacts to them behave as they do for a person. Nothing forces a pseudo-class.
- **Itself, before and after.** Each control is marked, measured at rest, put into the state and measured again. If it was replaced or moved, the gate says so rather than comparing two different elements.
- **What is painted.** Semi-transparent colours are composited down to the first opaque background, through slots and shadow hosts. Every run of text in a control is judged in the colour and on the fill of the element that holds it, and the worst is reported. Colours written in `oklch()`, `display-p3` and the like are converted to sRGB by the browser first.
- **Pixels where styles can't tell.** Over a photograph, a gradient, a blend or a faded ancestor, or when what is painted behind the text is not one of its ancestors (a fill drawn by a pseudo-element or a child, a layer laid behind it, an `<img>`), the gate hides the label for a moment, captures what is behind it and reports the label's contrast at its worst. Edge and focus figures there are measured against the typical colour around the control.
- **The whole focus indicator.** An outline, solid `box-shadow` rings and a border that changes are judged together, so a dark outline inside a light ring passes on any background. A tick box hidden behind a styled label is judged by what its label shows.
- **Settled.** It waits for transitions and animations to finish before measuring.
