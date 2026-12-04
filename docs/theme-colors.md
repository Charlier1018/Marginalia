# Theme colors

## Semantic text and action colors (2026-11-29)

`src/colorRoles.css` supplies shared content and action colors after the existing theme styles. Plant artwork, opacity, masks, page backgrounds, knowledge-basket custom colors and chart scales are unchanged.

| Role | Light | Dark |
| --- | --- | --- |
| Content | `#343a35` | `#e4e7e2` |
| Supporting text, dates, source labels | `#60695f` | `#b8bfb6` |
| Placeholder text | `#656d62` | `#a2aaa0` |
| Primary button fill | `#3c5647` | `#a9c28f` |
| Primary button text | `#ffffff` | `#283522` |
| Warning text | `#805d23` | `#e2c88f` |
| Error text | `#994b39` | `#efb09d` |

Metadata badges use neutral surfaces; green remains for branding, actions, selection and success. Saving uses amber, errors use brick red, with the existing status text and icons retained.

Checked supporting/placeholder text against the light paper and neutral badge surfaces: minimum 4.88:1 and 4.59:1 respectively. Against the dark base/card/badge surfaces: minimum 6.58:1 and 5.18:1. Primary button text is 8.03:1 (light) and 6.66:1 (dark). These checks exclude image overlays and custom basket surfaces; they are not a full accessibility audit. Both themes were visually reviewed in the local article library.

## Previous color conversion record

New theme and date colors, expressed in equivalent OKLCH values. Existing light layout colors remain in their original stylesheets. The table lists every color converted in this change.

| Before | After |
| --- | --- |
| `#0003` | `oklch(0 0 0 / 0.2)` |
| `#0005` | `oklch(0 0 0 / 0.3333)` |
| `#080d09b3` | `oklch(0.1518 0.0119 151.2472 / 0.702)` |
| `#11171170` | `oklch(0.1961 0.015 144.9767 / 0.4392)` |
| `#182211` | `oklch(0.2368 0.0341 133.236)` |
| `#191e1a` | `oklch(0.2283 0.0106 151.2849)` |
| `#191e1af5` | `oklch(0.2283 0.0106 151.2849 / 0.9608)` |
| `#1b221c` | `oklch(0.2427 0.0152 149.1742)` |
| `#1f271e` | `oklch(0.2617 0.02 142.0031)` |
| `#20321a12` | `oklch(0.2941 0.048 138.1712 / 0.0706)` |
| `#222922` | `oklch(0.2715 0.0162 145.1133)` |
| `#232d23` | `oklch(0.2842 0.0227 144.9473)` |
| `#252e26` | `oklch(0.2898 0.019 148.1623)` |
| `#293425` | `oklch(0.3099 0.0301 137.4489)` |
| `#2a3528` | `oklch(0.3144 0.0272 140.7712)` |
| `#2b342a` | `oklch(0.3131 0.0214 142.346)` |
| `#2c362a` | `oklch(0.3195 0.0249 140.4157)` |
| `#303e2c` | `oklch(0.3456 0.0357 138.7935)` |
| `#34412d` | `oklch(0.3574 0.0376 134.8683)` |
| `#34412e` | `oklch(0.3577 0.0361 135.9371)` |
| `#354132` | `oklch(0.3596 0.0298 139.4333)` |
| `#38482d80` | `oklch(0.3798 0.0486 133.1991 / 0.502)` |
| `#394735` | `oklch(0.3799 0.035 138.779)` |
| `#3a3324` | `oklch(0.3239 0.0269 85.8006)` |
| `#3a4637` | `oklch(0.3786 0.0295 139.4328)` |
| `#3a4638` | `oklch(0.3789 0.0281 141.1111)` |
| `#3b4d32` | `oklch(0.3968 0.0494 135.5334)` |
| `#3d2c26` | `oklch(0.311 0.0275 40.2999)` |
| `#3d4c32` | `oklch(0.3957 0.0462 132.5593)` |
| `#435a36` | `oklch(0.4386 0.0631 134.83)` |
| `#46533e` | `oklch(0.4245 0.0376 133.7173)` |
| `#47613b` | `oklch(0.4611 0.0668 136.2078)` |
| `#50663b` | `oklch(0.4808 0.0702 130.7138)` |
| `#566a45` | `oklch(0.4976 0.0612 131.3897)` |
| `#576136` | `oklch(0.4728 0.0649 119.6532)` |
| `#596d3d` | `oklch(0.5059 0.0748 127.3417)` |
| `#5b704b` | `oklch(0.5178 0.0613 132.2593)` |
| `#637a50` | `oklch(0.5497 0.0679 131.64)` |
| `#657f4e` | `oklch(0.5632 0.0778 131.2484)` |
| `#675838` | `oklch(0.4669 0.0511 85.3966)` |
| `#71865e` | `oklch(0.5924 0.0634 130.6445)` |
| `#738667` | `oklch(0.596 0.0509 133.4829)` |
| `#74924e` | `oklch(0.6206 0.1005 128.5143)` |
| `#77866b` | `oklch(0.6001 0.0435 131.3495)` |
| `#7e9a60` | `oklch(0.6501 0.0875 129.525)` |
| `#8a9b7d` | `oklch(0.6676 0.0473 131.7326)` |
| `#8fa875` | `oklch(0.6992 0.0766 129.4241)` |
| `#92a186` | `oklch(0.6895 0.0422 131.2343)` |
| `#95a087` | `oklch(0.6899 0.0378 126.7517)` |
| `#99b66c` | `oklch(0.7369 0.1045 126.2886)` |
| `#9fbf81` | `oklch(0.7654 0.0915 130.4915)` |
| `#a4b197` | `oklch(0.7429 0.0392 129.0646)` |
| `#a9c28f` | `oklch(0.7821 0.0749 129.2349)` |
| `#b0bda4` | `oklch(0.7813 0.0375 129.7716)` |
| `#bbd496` | `oklch(0.836 0.087 126.0502)` |
| `#bed4a7` | `oklch(0.8418 0.0652 128.9466)` |
| `#c1d4a6` | `oklch(0.8437 0.0652 126.0113)` |
| `#c3d9a0` | `oklch(0.8546 0.0795 125.185)` |
| `#c6dca6` | `oklch(0.8645 0.0757 125.9481)` |
| `#c6dcb0` | `oklch(0.8667 0.0636 129.3128)` |
| `#d6c093` | `oklch(0.8153 0.0646 84.8709)` |
| `#d7e7c4` | `oklch(0.9068 0.0496 127.4277)` |
| `#dce3d2` | `oklch(0.9058 0.024 125.2127)` |
| `#dce4d4` | `oklch(0.9084 0.0231 128.7464)` |
| `#e0c595` | `oklch(0.8348 0.07 81.7379)` |
| `#edb69d` | `oklch(0.82 0.0728 45.5947)` |
| `#eef3e6` | `oklch(0.9568 0.018 123.9728)` |
| `#f0efc9` | `oklch(0.9432 0.0497 106.0739)` |
| `#f2f4ec` | `oklch(0.9634 0.0108 118.0229)` |
| `#f3f5e9` | `oklch(0.9654 0.016 114.3733)` |
| `#fffefa` | `oklch(0.9967 0.0054 95.0974)` |
