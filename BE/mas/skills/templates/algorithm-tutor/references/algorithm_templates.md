# 常见算法模板

## 动态规划 (DP) 模板

```python
def dp_template(problem_input):
    """
    DP 五步法:
    1. 定义状态: dp[i] 表示什么
    2. 转移方程: dp[i] = f(dp[i-1], ...)
    3. 初始化: dp[0] = ?
    4. 遍历顺序: 从小到大 or 从大到小
    5. 返回值: dp[n] or max(dp)
    """
    n = len(problem_input)
    dp = [0] * (n + 1)
    
    # 初始化
    dp[0] = base_case
    
    # 遍历
    for i in range(1, n + 1):
        dp[i] = transition(dp, i)
    
    return dp[n]
```

## 二分查找模板

```python
def binary_search(nums, target):
    left, right = 0, len(nums) - 1
    while left <= right:
        mid = (left + right) // 2
        if nums[mid] == target:
            return mid
        elif nums[mid] < target:
            left = mid + 1
        else:
            right = mid - 1
    return -1
```

## DFS/BFS 模板

```python
# DFS
def dfs(node, visited):
    if node in visited:
        return
    visited.add(node)
    for neighbor in get_neighbors(node):
        dfs(neighbor, visited)

# BFS
from collections import deque
def bfs(start):
    queue = deque([start])
    visited = {start}
    while queue:
        node = queue.popleft()
        for neighbor in get_neighbors(node):
            if neighbor not in visited:
                visited.add(neighbor)
                queue.append(neighbor)
```
