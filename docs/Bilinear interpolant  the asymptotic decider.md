# Bilinear interpolant & the asymptotic decider

Marching squares · saddle point of a bilinear surface · closed-form decider · division-free sign test

## 📐 The bilinear interpolant

The unique surface through four corner values of a square that is **linear in $x$ for fixed $y$** and **linear in $y$ for fixed $x$**. On the unit square with corners $f_{00},f_{10},f_{01},f_{11}$:

$$f(x,y)=(1-x)(1-y)f_{00}+x(1-y)f_{10}+(1-x)y\,f_{01}+xy\,f_{11}$$

"Bi*linear*" = linear in each variable separately; the $xy$ term makes it **quadratic jointly**. So it is generally **not a plane**, and its isolines are **hyperbolas**, not straight segments.

Corner layout: $f_{00}$ bottom-left, $f_{10}$ bottom-right, $f_{01}$ top-left, $f_{11}$ top-right. $f_{00},f_{11}$ are one diagonal, $f_{10},f_{01}$ the other.

Shorthand used throughout:

$$a=f_{10}-f_{00},\quad b=f_{01}-f_{00},\quad c=f_{00}-f_{10}-f_{01}+f_{11}$$
$$f(x,y)=f_{00}+ax+by+cxy$$

$c$ is the **mixed second difference** — it measures the deviation from coplanarity.

## 🏇 The interior critical point is a saddle, never an extremum

$$\nabla f=\begin{pmatrix}a+cy\\ b+cx\end{pmatrix},\qquad H=\begin{pmatrix}0 & c\\ c & 0\end{pmatrix}$$

Eigenvalues of $H$ are $\pm c$. So for $c\neq 0$ the interior critical point is a **saddle**; the max and min of $f$ on the closed square always sit at the **corners**.

The confusion worth keeping: $\nabla f=0$ does **not** mean extremum — the second derivative decides, and here it is indefinite.

Saddle location (intersection of the asymptotes):

$$x^*=-\frac{b}{c}=\frac{f_{00}-f_{01}}{c},\qquad y^*=-\frac{a}{c}=\frac{f_{00}-f_{10}}{c}$$

If $c=0$ the surface is a plane, the isoline is straight, and there is no ambiguity at all.

## 🧮 Saddle value: substitute $\nabla f=0$ into $f$

"Substituting" means using the two gradient identities to simplify $f(x^*,y^*)$ instead of plugging in coordinates.

$$a+cy^*=0\;\Rightarrow\;a=-cy^*,\qquad b+cx^*=0\;\Rightarrow\;b=-cx^*$$

$$f(x^*,y^*)=f_{00}+(-cy^*)x^*+(-cx^*)y^*+cx^*y^* = f_{00}-cx^*y^*$$

Two cross terms cancel one of the three. With $x^*=-b/c,\;y^*=-a/c$:

$$\boxed{\,f(x^*,y^*)=f_{00}-\frac{ab}{c}=\frac{f_{00}f_{11}-f_{10}f_{01}}{f_{00}-f_{10}-f_{01}+f_{11}}\,}$$

The second form is the fully expanded one — the numerator/denominator form is often written $\delta$, with $f=\gamma(\alpha-\alpha_0)(\beta-\beta_0)+\delta$.

Compare this value to the isovalue: it decides which pairing the hyperbola realizes. The midpoint decider is the cruder cousin — it just evaluates at the centre, $m=\tfrac14(f_{00}+f_{10}+f_{01}+f_{11})$.

## 🔄 The value does not depend on the choice of $f_{00}$

The saddle is a geometric property of the surface, so relabelling corners cannot change its height. Check with $f_{00}=1,\,f_{10}=3,\,f_{01}=2,\,f_{11}=5$:

| Origin | Computation | Result |
|---|---|---|
| at $f_{00}$ | $1-\dfrac{(3-1)(2-1)}{1-3-2+5}$ | $-1$ |
| at $f_{11}$ | $5-\dfrac{(2-5)(3-5)}{5-2-3+1}$ | $-1$ |

The denominator changes sign under a corner swap and the numerator adjusts accordingly; the ratio is invariant. Pick whichever corner is convenient.

## ⚠️ Edge case $c\approx 0$: kill the division

Exactly $c=0$: coplanar, straight isoline, both pairings identical — nothing to decide. The real danger is **small nonzero $c$**, where $ab/c$ blows up.

Sign of $f(x^*,y^*)-\text{isov}$:

$$f(x^*,y^*)-\text{isov}=\frac{(f_{00}-\text{isov})\,c-ab}{c}$$

Compare the sign of the numerator times the denominator instead of the quotient:

$$\operatorname{sign}\bigl(f(x^*,y^*)-\text{isov}\bigr)=\operatorname{sign}\Bigl(\bigl[(f_{00}-\text{isov})c-ab\bigr]\cdot c\Bigr)$$

```c
float N = (f00 - isov) * c - a * b;
float D = N * c;   // sign of D decides the pairing
```

No division, no blow-up as $c\to 0$; when $c=0$ exactly, $D=0$ and either topology is fine.

**Free simplification at $\text{isov}=0$.** Expanding the numerator with $a,b,c$ written out in the corners:

$$f_{00}c-ab=f_{00}(f_{00}-f_{10}-f_{01}+f_{11})-(f_{10}-f_{00})(f_{01}-f_{00})=f_{00}f_{11}-f_{10}f_{01}$$

So for zero-crossing data the whole test collapses to

$$D=(f_{00}f_{11}-f_{10}f_{01})\cdot c$$

two products and one subtraction of them — no $f_{00}-\text{isov}$ term at all. This is exactly the $Q$ test from BorisTheBrave's write-up, $Q=\text{tl}\cdot\text{br}-\text{bl}\cdot\text{tr}$, with the sign convention of whichever diagonal is called "high". For $\text{isov}\neq 0$ you must keep the $(f_{00}-\text{isov})c$ term; the cancellation only happens at zero.

## 🔀 What the sign actually decides

Not a free "topology choice" — the hyperbola is **fixed** by the four corners and the isovalue. The sign of $D$ only says which of its two branch-orientations it has.

**Contour segments always join adjacent edges** (edges sharing a corner), never opposite ones. So the only two possibilities are:

- bottom→left and top→right, or
- bottom→right and top→left

Never bottom→top. The sign of $D$ decides whether the bottom crossing goes **left or right** (and the top crossing takes the opposite side).

Geometric reading of the sign:
- $D>0$ — saddle above the isovalue: the **high region is connected through the centre**, each low corner is cut off individually.
- $D<0$ — saddle below the isovalue: the **low region is connected through the centre**, each high corner is cut off.

Which pairing "left/right" that corresponds to depends on which diagonal holds the high corners — case **5** vs. case **10** in the standard numbering.

## 💻 Implementation notes

- [ ] Per cell, compute $a,b,c$ once — three subtractions — then the saddle value is $f_{00}-ab/c$: one multiply, one divide. Cheaper than re-expanding the full expression.
- [ ] Guard the denominator: use the division-free $D=N\cdot c$ form, fall back to either pairing when $D=0$.
- [ ] For zero-crossing data drop straight to $D=(f_{00}f_{11}-f_{10}f_{01})c$ — see the simplification above.
- [ ] Only cases 5 and 10 are ambiguous; skip cells with $n=0$ or $n=15$.
- [ ] Edge crossings by linear interpolation: $t=(\text{isov}-v_0)/(v_1-v_0)$ along each edge.
- [ ] Both cells sharing a face see the same four corner values, so they make the same decision — no cracks.
- [ ] Sanity check: in the ambiguous configurations the saddle always lands inside $[0,1]^2$, so the test is only ever consulted where it is meaningful.

## 📚 Sources

- The Asymptotic Decider: Removing the Ambiguity in Marching Cubes — Greg Nielson & Bertrand Hamann, IEEE Visualization 1991; the 3D case uses a lookup table, the 2D derivation above is the transparent version.
- Asymptotic decider — [Wikipedia](https://en.wikipedia.org/wiki/Asymptotic_decider): $f(\alpha,\beta)=\gamma(\alpha-\alpha_0)(\beta-\beta_0)+\delta$, $\delta$ = value at the asymptote intersection.
- Resolving Ambiguities in Marching Squares — [BorisTheBrave](https://www.boristhebrave.com/2022/01/03/resolving-ambiguities-in-marching-squares/): the equivalent test $Q=\text{tl}\cdot\text{br}-\text{bl}\cdot\text{tr}$ for zero-crossing data.
- Marching Cubes — [Stony Brook / UBC slides](https://www3.cs.stonybrook.edu/~mueller/teaching/cse564/marchingCubes.pdf): $S_\alpha,T_\alpha$ formulas.
