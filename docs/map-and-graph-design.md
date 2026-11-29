# The map and the graph: what the reader sees

Read this before you change the map page or the graph page.

## The rule

A reader looks, and does not read. Each screen must make sense with its text hidden. Position,
size, colour, shape and a small chart come first. A word names a thing or confirms it.

## The faults the redesign answers

An audit in October 2026 looked at each page at three widths and in the two themes. The faults
were in the two canvases, where an automatic WCAG check cannot look:

- The legend of the map did not show the order of the chain or the size of each stage.
- The colours of the products were near the colours of the stages, so the reader could not tell a
  link from a point by its colour.
- The flat map and the animated globe shared one switch, and a change of mode kept a part of the
  old state. The site now has one map, with one Chain switch (see the rules below).
- The map and the graph each built their own card of the selection.
- The graph left markers out with no sign to the reader.

## The decision for the map

The question: how does a new reader understand the map in one view? Three options went to an
expert panel (a journalist, an OSINT expert and a skeptic):

| Option | Verdict |
|---|---|
| A. The legend becomes the chain: the stages in their order, joined by arrows, each with its colour and a bar of its count. A press puts one stage forward and dims the rest. | Chosen by the three experts. |
| B. Clusters by region, and links with a width from their volume. | Refused. Many links have no volume, so the width would show the missing data and not the flow. A cluster hides the geography that shows the chain. |
| C. A guided first view: one example chain with numbers on the map. | Held. One example can teach the wrong thing, and no check shows that the data holds one complete chain at each step. |

The skeptic added one change that the panel accepted: with every product shown, a link is one
neutral grey. A product chip gives the links of that product their colour. So in the first view,
hue means the stage and nothing else.

## The rules of the operator

- **The map is the graph on a map.** It draws every entity that has a position, with the rail of
  the types at the left and the card of the selection at the right, as the graph does. The Chain
  mode of the same map colours each point by its stage and draws the links. The globe is a
  projection of the same map, and no second map exists. The ground is the plan or the satellite,
  with a date for the satellite.
- **One card for the two pages.** The card of an entity and of a relation on the map is the card of
  the graph. No page builds a second card. An exit point is a ring and not a record, so it has
  no card.
- **A selection on the graph keeps every node.** A click on a node puts its neighbours forward and
  never removes the other nodes. Only the neighbourhood view, which the reader opens on purpose,
  draws one entity and its neighbours alone.

## What the pages do now

- **The selection panel.** The map and the graph use one shared panel. It is a column on a wide
  screen and a sheet at the bottom of a phone. It closes with its button or with Escape, and it
  gives the focus back to the control that opened it.
- **The rail of the map.** It is the rail of the graph: one row for each entity type, with a count,
  a switch that hides the points of the type, and the list of the names. A name selects its point.
  On a phone, the rail is a drawer, as on the graph.
- **One map, one legend.** The selected entity and the selected relation are in the address, so
  the back button keeps them. The chain strip is the one legend of the stages: the six steps of
  the chain, each with its colour and its count.
- **The selection on the graph.** The selected node has a ring. Its direct neighbours are in full
  colour, larger, and named. The neighbours at two steps are fainter. Each other node stays
  on the canvas, dimmed. The camera moves to the node and its direct neighbours.
- **The marker meter.** When the cap cuts markers, a small bar on the graph shows the part that is
  drawn and the number that is not. It has the shape and the colour of a marker, so it needs no
  legend. It is absent when the cap cuts nothing.
- **The views of the graph.** The whole corpus drawn at one time is a ball of nodes that answers no
  question. So each view draws only the entities that one question needs, and the switch names the
  view in force. A caption under the switch states the rule of the view, and the record count of
  separate groups, so a reader does not read a broken chain as one chain.
  - *Key network*, the default: who are the central players, and how do they connect? It draws the
    entities with the most operational links and each entity that links two of them. A flag link
    and a link of designation rank no entity, because a flag registry and a legal act are
    administrative stars of hundreds of links.
  - *Neighbourhood*: what is around this entity? It draws one entity and each relation it has, of
    every family. A second step goes through the operational links only, for the same reason. A
    search pick, a link into the graph, or the switch with an entity selected opens it. The
    address holds the entity, so the store never opens this view.
  - *Oil and gas*: how does oil and gas move from the field and the refinery, through the port and
    the tanker, to the buyer? It draws the entities that a flow, a load, a discharge or a
    ship-to-ship transfer touches.
  - *Military supply*: who supplies the arms industry? It draws the entities that a supply of items
    touches.
  - *All*: every entity and every relation, as an explicit choice. An entity with fewer than three
    links is small and dim.
  A drawn entity can hold more relations than the view shows, because the other end is out of the
  picture. The status line states the shown count against the total, so the reader sees the cut.
  The search of the page reaches every entity, also one out of the view.
- **How the views were chosen.** A panel of experts chose them for the release of 2026-11-30. The
  release lists no critical entity, so the key network ranks by links. The page says "most
  connected" and never "critical" until a release names them. A view of the designated network
  and a view of ownership were refused: each draws thousands of entities, and the neighbourhood
  answers the same question for one entity.
