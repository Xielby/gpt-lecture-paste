const lectureLayouts = [
  {
    "source": "**线性空间**\n已经定义向量加法和数乘\n引入内积运算\n**欧氏空间**\n实数域\n**酉空间**\n复数域\n根据内积建立几何性质\n**空间的度量**\n长度、距离、夹角、正交\nCauchy 不等式、三角不等式\n将向量之间的内积组织为矩阵\n**Gram 矩阵**\n判断向量组的线性相关性\n当向量组为一组基时\n**度量矩阵**\n用坐标计算内积、研究基变换",
    "replacement": "```gpt-flow\n**线性空间**\n已经定义向量加法和数乘\n\n↓ 引入内积运算\n\n**欧氏空间**\n实数域\n||\n**酉空间**\n复数域\n\n↓ 根据内积建立几何性质\n\n**空间的度量**\n长度、距离、夹角、正交\nCauchy 不等式、三角不等式\n\n↓ 将向量之间的内积组织为矩阵\n\n**Gram 矩阵**\n判断向量组的线性相关性\n\n↓ 当向量组为一组基时\n\n**度量矩阵**\n用坐标计算内积、研究基变换\n```"
  },
  {
    "source": "人为定义内积\n$(\\alpha,\\beta)=\\alpha^TA\\beta$\n对称性要求$A^T=A$\n正定性要求$\\alpha^TA\\alpha>0$\n**A 必须是实对称正定矩阵**",
    "replacement": "```gpt-flow\n人为定义内积\n$(\\alpha,\\beta)=\\alpha^TA\\beta$\n\n↓\n\n对称性要求$A^T=A$\n||\n正定性要求$\\alpha^TA\\alpha>0$\n\n↓\n\n**A 必须是实对称正定矩阵**\n```"
  },
  {
    "source": "内积的正定性\n构造向量，利用内积非负\n**Cauchy-Schwarz 不等式**\n$|(\\alpha,\\beta)|\\leq\\|\\alpha\\|\\|\\beta\\|$\n展开 $\\|\\alpha+\\beta\\|^2$\n利用 Cauchy 不等式放缩交叉项\n**三角不等式**\n$\\|\\alpha+\\beta\\|\\leq\\|\\alpha\\|+\\|\\beta\\|$",
    "replacement": "```gpt-flow\n内积的正定性\n\n↓ 构造向量，利用内积非负\n\n**Cauchy-Schwarz 不等式**\n$|(\\alpha,\\beta)|\\leq\\|\\alpha\\|\\|\\beta\\|$\n\n↓ 展开 $\\|\\alpha+\\beta\\|^2$\n利用 Cauchy 不等式放缩交叉项\n\n**三角不等式**\n$\\|\\alpha+\\beta\\|\\leq\\|\\alpha\\|+\\|\\beta\\|$\n```"
  },
  {
    "source": "两个单位向量之间的夹角\n## **60****°**\n0°\n90°\n180°\n内积（单位向量）\n# **0.500**\n向量关系\n## **锐角**",
    "replacement": "```gpt-angle\n60\n```"
  },
  {
    "source": "Gram 矩阵的结构（以四个向量为例，点击矩阵元素）\n$\\alpha_1$\n$\\alpha_2$\n$\\alpha_3$\n$\\alpha_4$\n$\\alpha_1$\n$a_{11}$\n$a_{12}$\n$a_{13}$\n$a_{14}$\n$\\alpha_2$\n$a_{21}$\n$a_{22}$\n$a_{23}$\n$a_{24}$\n$\\alpha_3$\n$a_{31}$\n$a_{32}$\n$a_{33}$\n$a_{34}$\n$\\alpha_4$\n$a_{41}$\n$a_{42}$\n$a_{43}$\n$a_{44}$\n$$\na_{12}=(\\alpha_1,\\alpha_2)\n$$\n非对角线元素：记录两个向量之间的内积关系。如果两个向量正交，该元素就是零。",
    "replacement": "```gpt-gram\n4 1 2\n```"
  },
  {
    "source": "向量组线性相关\n线性相关的定义\n存在非零系数向量 $x$\n$\\displaystyle\\sum_{i=1}^kx_i\\alpha_i=0$\n利用 Gram 矩阵定义及内积正定性\n$Ax=0$ 存在非零解\n$\\operatorname{rank}(A)<k$\n$A$ 不可逆\n**Gram 行列式等于零**\n$\\det A=0$",
    "replacement": "```gpt-flow\n向量组线性相关\n\n↓ 线性相关的定义\n\n存在非零系数向量 $x$\n$\\displaystyle\\sum_{i=1}^kx_i\\alpha_i=0$\n\n↓ 利用 Gram 矩阵定义及内积正定性\n\n$Ax=0$ 存在非零解\n$\\operatorname{rank}(A)<k$\n$A$ 不可逆\n\n↓\n\n**Gram 行列式等于零**\n$\\det A=0$\n```"
  },
  {
    "source": "**标准正交基**\n$$\nA=\\begin{pmatrix}1&0\\\\0&1\\end{pmatrix}\n$$\n$$\n(\\alpha,\\beta)=x^Ty\n$$\n**一般基**\n$$\nA=\\begin{pmatrix}1&1\\\\1&2\\end{pmatrix}\n$$\n$$\n(\\alpha,\\beta)=x^TAy\n$$",
    "replacement": "```gpt-figure\n<div style=\"display:flex;flex-wrap:wrap;gap:8px\">\n<div style=\"flex:1;text-align:center;padding:8px;border:1px solid var(--background-modifier-border);border-radius:8px\"><strong>标准正交基</strong><svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 180 110\" width=\"170\" height=\"104\"><path d=\"M20 84H163 M64 100V7\" fill=\"none\" stroke=\"#9a9ea4\" stroke-width=\"1\"/><path d=\"M64 84H122 M116 80L123 84L116 88\" fill=\"none\" stroke=\"#4882bc\" stroke-width=\"2.5\"/><path d=\"M64 84L64 26 l-4 7 m4 -7 l4 7\" fill=\"none\" stroke=\"#429079\" stroke-width=\"2.5\"/></svg><span data-gpt-tex=\"A=\\begin{pmatrix}1&amp;0\\\\0&amp;1\\end{pmatrix}\" data-gpt-display=\"\"></span><span data-gpt-tex=\"(\\alpha,\\beta)=x^Ty\" data-gpt-display=\"\"></span></div>\n<div style=\"flex:1;text-align:center;padding:8px;border:1px solid var(--background-modifier-border);border-radius:8px\"><strong>一般基</strong><svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 180 110\" width=\"170\" height=\"104\"><path d=\"M20 84H163 M64 100V7\" fill=\"none\" stroke=\"#9a9ea4\" stroke-width=\"1\"/><path d=\"M64 84H122 M116 80L123 84L116 88\" fill=\"none\" stroke=\"#4882bc\" stroke-width=\"2.5\"/><path d=\"M64 84L122 26 l-8 2 m8 -2 l-2 8\" fill=\"none\" stroke=\"#429079\" stroke-width=\"2.5\"/></svg><span data-gpt-tex=\"A=\\begin{pmatrix}1&amp;1\\\\1&amp;2\\end{pmatrix}\" data-gpt-display=\"\"></span><span data-gpt-tex=\"(\\alpha,\\beta)=x^TAy\" data-gpt-display=\"\"></span></div>\n</div>\n```"
  },
  {
    "source": "已知：新旧基之间的关系$\\mathcal E'=\\mathcal EC$同一个向量在两组基下的表示$\\mathcal Ex=\\mathcal E'x'$\n**得到坐标变换关系**\n$x=Cx',\\quad y=Cy'$\n同一对向量的内积不随基的改变而改变$x'^TBy'=x^TAy$代入坐标变换关系$x'^TBy'=x'^TC^TACy'$\n**最终结论**\n$B=C^TAC$",
    "replacement": "```gpt-flow\n已知：新旧基之间的关系$\\mathcal E'=\\mathcal EC$\n同一个向量在两组基下的表示$\\mathcal Ex=\\mathcal E'x'$\n\n↓\n\n**得到坐标变换关系**\n$x=Cx',\\quad y=Cy'$\n\n↓\n\n同一对向量的内积不随基的改变而改变$x'^TBy'=x^TAy$\n代入坐标变换关系$x'^TBy'=x'^TC^TACy'$\n\n↓\n\n**最终结论**\n$B=C^TAC$\n```"
  },
  {
    "source": "**1**\n**定义内积**\n正定性、齐次性、对称性、可加性。\n$(\\alpha,\\beta)=\\alpha^H B\\beta$这种定义成立的条件：B 为 Hermite 正定矩阵。\n**2**\n**利用内积定义几何量**\n$\\|\\alpha\\|=\\sqrt{(\\alpha,\\alpha)}$$d(\\alpha,\\beta)=\\|\\alpha-\\beta\\|$$\\alpha\\perp\\beta\\iff(\\alpha,\\beta)=0$\n**3**\n**两个核心不等式**\n$|(\\alpha,\\beta)|\\leq\\|\\alpha\\|\\|\\beta\\|$$\\|\\alpha+\\beta\\|\\leq\\|\\alpha\\|+\\|\\beta\\|$由内积正定性推出 Cauchy 不等式，再推出三角不等式。\n**4**\n**Gram 矩阵**\n$a_{ij}=(\\alpha_i,\\alpha_j)$$x^HAx=\\left\\|\\sum_i x_i\\alpha_i\\right\\|^2$利用这一核心等式，判断半正定、正定以及向量组的线性相关性。\n**5**\n**度量矩阵**\n$a_{ij}=(\\varepsilon_i,\\varepsilon_j)$$(\\alpha,\\beta)=x^HAy$本质上是由基构造的 Gram 矩阵，一定正定。\n**6**\n**基变换**\n$\\mathcal E'=\\mathcal EC$$x=Cx'$$B=C^HAC$由于向量的内积不变，因此可以推出度量矩阵的变换关系。",
    "replacement": "### 1. 定义内积\n\n正定性、齐次性、对称性、可加性。\n\n$(\\alpha,\\beta)=\\alpha^H B\\beta$\n\n这种定义成立的条件：B 为 Hermite 正定矩阵。\n\n### 2. 利用内积定义几何量\n\n$\\|\\alpha\\|=\\sqrt{(\\alpha,\\alpha)}$\n\n$d(\\alpha,\\beta)=\\|\\alpha-\\beta\\|$\n\n$\\alpha\\perp\\beta\\iff(\\alpha,\\beta)=0$\n\n### 3. 两个核心不等式\n\n$|(\\alpha,\\beta)|\\leq\\|\\alpha\\|\\|\\beta\\|$\n\n$\\|\\alpha+\\beta\\|\\leq\\|\\alpha\\|+\\|\\beta\\|$\n\n由内积正定性推出 Cauchy 不等式，再推出三角不等式。\n\n### 4. Gram 矩阵\n\n$a_{ij}=(\\alpha_i,\\alpha_j)$\n\n$x^HAx=\\left\\|\\sum_i x_i\\alpha_i\\right\\|^2$\n\n利用这一核心等式，判断半正定、正定以及向量组的线性相关性。\n\n### 5. 度量矩阵\n\n$a_{ij}=(\\varepsilon_i,\\varepsilon_j)$\n\n$(\\alpha,\\beta)=x^HAy$\n\n本质上是由基构造的 Gram 矩阵，一定正定。\n\n### 6. 基变换\n\n$\\mathcal E'=\\mathcal EC$\n\n$x=Cx'$\n\n$B=C^HAC$\n\n由于向量的内积不变，因此可以推出度量矩阵的变换关系。"
  }
];
