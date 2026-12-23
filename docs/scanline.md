# The Scanline Contour Algorithm

## What it does

The input is a greyscale image stored as a flat buffer of 8-bit values, together with
the image width, height, and a threshold value. The algorithm finds all contour lines
— the boundaries where the image value crosses the threshold — and returns each
contour as a polyline. Each polyline is a flat array of coordinate pairs.

A contour point lies wherever the threshold is crossed along a tile edge — one corner
above, one below the threshold. The tile containing that edge adds the intersection
point to a contour path. Which path it is added to, and whether a new one is started,
is what the tile decides using the edge pairings.

The algorithm visits the image in tiles. Every tile is a 2×2 block of pixels, and
adjacent tiles share their corner pixels. The tile decides how the crossing points on
its edges are joined (start a new path, extend one, merge two, or close a loop), and
that is what stitches the individual crossing points into whole polylines.

## Corners and edges

A tile has four corners, named by their position: bottom-left, bottom-right,
top-right, top-left. Each corner is either above or below the threshold.

Each corner is given a bit position, arranged clockwise starting from bottom-left:

- bit 0: bottom-left
- bit 1: bottom-right
- bit 2: top-right
- bit 3: top-left

A corner's bit is set to 1 if its pixel value is greater than or equal to the
threshold, otherwise 0.

Each tile also has four edges, connecting pairs of corners:

- bottom edge: bottom-left to bottom-right
- right edge: bottom-right to top-right
- top edge: top-right to top-left
- left edge: top-left to bottom-left

An edge is called *crossed* when its two corner pixels are on different sides of the
threshold. That is when a contour point lies on that edge.

## The corner case index

Combining the four corner bits gives a number from 0 to 15, the *case index*. Each
case has a known set of crossed edges, and the same set of crossed edges happens for
every tile with that case. This makes it convenient to look up crossed edges from a
small table instead of computing them each time.

In particular, complementary cases have the same crossed edges. For example, the case
where only the bottom-left corner is above the threshold has the same two crossed
edges as the case where only the top-right corner is above the threshold. The
algorithm does not need to distinguish these complementary cases at all, because the
crossings are what matter.

## Ambiguous cases

Two cases have all four edges crossed: the case where bottom-left and top-right are
above the threshold, and the case where bottom-right and top-left are above the
threshold. In these cases the four crossings can be paired in one of two ways, and
the tile's corner bits alone cannot decide which pairing is correct.

The disambiguation uses the average of the four corners. If the average is on the
same side of the threshold as the two diagonal corners, those two corners are
connected through the center, and the contour separates the other two corners from
each other. Otherwise each diagonal corner is separated from the other.

This gives two possible pairings. One pairing connects the top and left crossings to
each other and the bottom and right crossings to each other. The other pairing
connects the left crossing to the bottom crossing and the top crossing to the right
crossing.

## Scan order

The algorithm visits tiles row by row, and within a row from left to right. This
order matters because each tile depends on information produced by tiles above it and
to its left.

Each tile has two *incoming* edges and two *outgoing* edges. The incoming edges are
the top and the left edges. The outgoing edges are the bottom and the right edges.

The top edge is shared with the tile directly above, which was visited one row
earlier. The left edge is shared with the tile directly to the left, which was visited
one step earlier. Any reference held on a top edge or left edge was placed there by
one of those earlier tiles.

The bottom edge is shared with the tile directly below, which will be visited one row
later. The right edge is shared with the tile directly to the right, which will be
visited one step later. Any reference placed on those edges is meant to be read by
those later tiles.

## Paths and how points are stored

A path is a growing sequence of points. To allow adding points to either end cheaply,
each path stores its points in two separate arrays called the front array and the back
array.

The front array stores points in reverse order: the front end of the path is at the
last position. New points added to the front are pushed onto the end of this array.
When the path is finally output, this array is read from the end back to the start.

The back array stores points in normal order: the back end of the path is at the last
position. New points added to the back are pushed onto the end of this array. When the
path is output, this array is read from start to end.

The complete polyline is the front array read backwards, followed by the back array
read forwards.

Each path also has two bookkeeping fields, `frontInTop` and `backInTop`, which record
the index in the top array (described below) where the path's front end or back end
is referenced. If the end is not referenced in the top array, the field is -1.

## Edge references

This is the central mechanism of the algorithm. When a contour crosses a tile edge,
the edge holds a reference to one end of a path. The reference is stored as a signed
integer:

- a positive value `pathIndex + 1` means the path's front end is on this edge
- a negative value `-(pathIndex + 1)` means the path's back end is on this edge
- zero means no path is on this edge

Using path indices rather than path objects avoids having to update references when
paths are merged. Only the *index* of the surviving path and the sign of the
reference need to be updated.

There are exactly two places where references live.

### The top array

One reference per image column. The entry at column `x` holds the reference for the
top edge of the current tile at column `x`. It is written by the tile above when that
tile processes its bottom edge, and read by the tile below when that tile processes
its top edge. The tile's top edge and the tile-above's bottom edge are the same edge,
so the reference is just passed forward through the scan.

### The left reference

A single variable holding the reference for the left edge of the current tile. It is
written by the previous tile's right edge and read by the current tile's left edge.
It is not stored in the top array because there is only one left edge per tile, not
one per column.

The left reference must be cleared to zero at the start of every row. This is because
no tile processes a right edge before the first tile of a row, so there is no
reference to inherit for the first tile's left edge. Without this reset, the value
left over from the previous row would be read as if it came from the tile to the
left.

## Tracking where ends live

A path has two ends, and each end may be referenced somewhere — either in the top
array at some index, or in the left reference, or nowhere at all (for example, if the
end is at the image border, or the two ends have just been connected by a loop
closure).

The fields `frontInTop` and `backInTop` on each path record the top array index where
that end is referenced, or -1 if it is not referenced in the top array. This is
necessary for merging. When two paths merge, the merged path has new ends, and any
top array entries that referred to the old ends must now refer to the new ends.
Without the tracking fields, finding those entries would require scanning the entire
top array. With them, the entries are looked up directly in constant time.

The tracking is updated whenever the algorithm writes a reference to the top array.
The tracking is set to -1 when the reference goes to the left reference (which is not
in the top array), or when an end is connected to another end (a loop closure) and no
longer exists separately.

## Operations on each edge pair

For each tile, after looking up which edges are crossed, the algorithm determines the
list of edge pairs. Usually there is one pair; in the ambiguous cases there are two.

For each pair, the algorithm reads the incoming references (if the edge is incoming)
from the top array entry for the current column or from the left reference.
Immediately after reading, those references are set to zero in the local variables, so
that a second pair in an ambiguous tile cannot read the same reference twice.

There are four possible outcomes.

### Spawn

If neither edge has a reference, neither end of a new contour exists yet. The
algorithm creates a new path with the two outgoing crossing points as its front end
and back end. The new path's front end is placed as a reference on the `edge1` side,
and its back end on the `edge2` side. Since both edges are outgoing, the references
are written into the top array and the left reference.

### Extend

If exactly one edge has a reference, one end of an existing path is on that edge and
the other edge is where the contour continues. The algorithm adds the other edge's
crossing point to the referenced end of the path, and moves the reference to the
outgoing side. The path is not created; it just grows by one point.

### Merge

If both edges have references and they refer to two different paths, the two paths
are joined. The point where the two paths meet is the tile, and this meeting point is
already represented by the crossings on the two incoming edges. No new point is
added. The algorithm merges the smaller path into the larger one (details below). The
two incoming references are the two ends being joined. After the merge, the larger
path's front end is the larger path's old inactive end, and the larger path's back
end is the smaller path's old inactive end.

### Loop closure

If both edges have references and they refer to the same path, the path is closing on
itself. Both ends are being joined, no new path is created, and no point is added.
The path is complete. Both ends are now connected, so the tracking fields are cleared
to -1 and no new references are placed on outgoing edges.

## Border handling

A zero reference on an incoming edge means one of two things: either the reference
was cleared by the previous tile (normally because the previous tile's outgoing edge
was not crossed), or the incoming edge lies on the image border (the top edge of the
image for a top edge, the left edge of the image for a left edge), where no previous
tile exists.

These two cases can be distinguished by whether the edge is crossed. If it is crossed
and the reference is zero, the current tile is at the image border for that edge, and
the contour enters or leaves the image there. The algorithm creates a new path
starting with a single point at the border crossing. That new path's only point is
its back end, so the reference placed on the incoming edge is negative. The rest of
the tile's processing then works as usual: an extend moves the point forward, and a
merge joins the border path with another path.

Handling this inline means there is no separate pass over the borders of the image
after scanning. Every path is added to the list of paths from the moment it is
created, and no special handling is needed when a path is finished.

## Small-to-large merge

When two paths merge, one path's points are copied into the other path's array. If
many merges involve one very long path and many short paths, and the short path is
always the one copied into the long path, the long path's points would be recopied
many times. To prevent this, the algorithm always merges the smaller path into the
larger one. The size of a path is the total number of coordinates in its two arrays.

With this rule, each point is copied at most a logarithmic number of times (relative
to the number of paths), which keeps the total copying cost manageable even for
images that produce very long contours.

## The top array update during merge

After merging, two top array entries may need updating.

**The entry where the larger path's inactive end lived.** Before the merge, this end
was either the larger path's front end or its back end, depending on which end was
active at the tile. After the merge, this end is the merged path's front end. So the
reference at that top array entry must change to positive, if it was negative. If it
was already positive (when the inactive end was already the front end), the entry
does not need to change.

**The entry where the smaller path's inactive end lived.** Before the merge, this end
was an end of the smaller path. After the merge, this end is the merged path's back
end. So the reference at that top array entry must change to the negative form of the
larger path's index.

The tracking fields are then updated: the larger path's `frontInTop` becomes the
location of its old inactive end, and its `backInTop` becomes the location of the
smaller path's old inactive end.

## Summary of state

Between tiles the algorithm keeps only three pieces of state:

- **The list of all paths** created so far. Every path lives in this list from
  creation. A path marked dead has been merged into another path and is skipped on
  output.
- **The top array**, one reference per column. It carries references across row
  boundaries.
- **The left reference**, one value. It carries a reference across tiles within a row,
  and is cleared at the start of each row.

Each path additionally carries its two point arrays and two tracking fields. No other
state is needed. The algorithm finishes with a final pass over the path list, reading
each surviving path's points in output order.