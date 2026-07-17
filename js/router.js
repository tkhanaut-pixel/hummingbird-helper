/* ============================================
   蜂鸟众包辅助决策工具 - 线路规划引擎
   优先避免超时 > 收入效率 > 减少绕路
   ============================================ */

var Router = (function () {
  'use strict';

  // 区域间预估时间矩阵 (分钟)
  var AREA_TRAVEL = {
    '华强新天地': { '华强新天地': 0, '后营商圈': 8, '万达广场': 5, '上东国际': 10, '御景园': 12, '开发区': 8, '老城区': 15, '东区': 18, '大学城': 12, '高铁站': 20, '市政府': 15, '其他区域': 15 },
    '后营商圈': { '华强新天地': 8, '后营商圈': 0, '万达广场': 7, '上东国际': 6, '御景园': 5, '开发区': 10, '老城区': 14, '东区': 17, '大学城': 13, '高铁站': 18, '市政府': 13, '其他区域': 14 },
    '万达广场': { '华强新天地': 5, '后营商圈': 7, '万达广场': 0, '上东国际': 8, '御景园': 10, '开发区': 6, '老城区': 12, '东区': 16, '大学城': 10, '高铁站': 18, '市政府': 12, '其他区域': 13 },
    '上东国际': { '华强新天地': 10, '后营商圈': 6, '万达广场': 8, '上东国际': 0, '御景园': 4, '开发区': 8, '老城区': 15, '东区': 18, '大学城': 14, '高铁站': 20, '市政府': 15, '其他区域': 15 },
    '御景园': { '华强新天地': 12, '后营商圈': 5, '万达广场': 10, '上东国际': 4, '御景园': 0, '开发区': 10, '老城区': 16, '东区': 19, '大学城': 15, '高铁站': 21, '市政府': 16, '其他区域': 16 },
    '开发区': { '华强新天地': 8, '后营商圈': 10, '万达广场': 6, '上东国际': 8, '御景园': 10, '开发区': 0, '老城区': 12, '东区': 15, '大学城': 12, '高铁站': 17, '市政府': 13, '其他区域': 14 },
    '老城区': { '华强新天地': 15, '后营商圈': 14, '万达广场': 12, '上东国际': 15, '御景园': 16, '开发区': 12, '老城区': 0, '东区': 10, '大学城': 14, '高铁站': 12, '市政府': 6, '其他区域': 10 },
    '东区': { '华强新天地': 18, '后营商圈': 17, '万达广场': 16, '上东国际': 18, '御景园': 19, '开发区': 15, '老城区': 10, '东区': 0, '大学城': 8, '高铁站': 6, '市政府': 10, '其他区域': 12 },
    '大学城': { '华强新天地': 12, '后营商圈': 13, '万达广场': 10, '上东国际': 14, '御景园': 15, '开发区': 12, '老城区': 14, '东区': 8, '大学城': 0, '高铁站': 12, '市政府': 14, '其他区域': 14 },
    '高铁站': { '华强新天地': 20, '后营商圈': 18, '万达广场': 18, '上东国际': 20, '御景园': 21, '开发区': 17, '老城区': 12, '东区': 6, '大学城': 12, '高铁站': 0, '市政府': 14, '其他区域': 15 },
    '市政府': { '华强新天地': 15, '后营商圈': 13, '万达广场': 12, '上东国际': 15, '御景园': 16, '开发区': 13, '老城区': 6, '东区': 10, '大学城': 14, '高铁站': 14, '市政府': 0, '其他区域': 10 },
    '其他区域': { '华强新天地': 15, '后营商圈': 15, '万达广场': 15, '上东国际': 15, '御景园': 15, '开发区': 14, '老城区': 10, '东区': 12, '大学城': 14, '高铁站': 15, '市政府': 10, '其他区域': 8 }
  };

  function getTravelTime(areaA, areaB) {
    if (!areaA || !areaB) return 10;
    var row = AREA_TRAVEL[areaA];
    if (row) {
      var t = row[areaB];
      if (t !== undefined) return t;
    }
    return AREA_TRAVEL['其他区域'] ? (AREA_TRAVEL['其他区域'][areaB] || 10) : 10;
  }

  // --- 生成规划 ---

  function generatePlan(currentPosition) {
    var orders = Store.getActiveOrders();
    var settings = Store.getSettings();
    var now = new Date();

    if (orders.length === 0) {
      var emptyPlan = createEmptyPlan(now);
      Store.saveRoutePlan(emptyPlan);
      return emptyPlan;
    }

    // 构建步骤模板
    var orderStepsMap = {};
    var allTemplates = [];

    orders.forEach(function (order) {
      var templates = [];
      if (order.status === CONFIG.orderStatus.ACCEPTED) {
        // 待取餐：需要取餐+送达
        templates.push({
          orderId: order.id,
          type: CONFIG.stepType.PICKUP,
          locationName: order.shopName,
          area: order.shopArea || '其他区域',
          order: order
        });
        templates.push({
          orderId: order.id,
          type: CONFIG.stepType.DROPOFF,
          locationName: order.dropoffArea,
          area: order.dropoffArea || '其他区域',
          order: order
        });
      } else if (order.status === CONFIG.orderStatus.PICKED_UP) {
        // 已取餐：只需送达
        templates.push({
          orderId: order.id,
          type: CONFIG.stepType.DROPOFF,
          locationName: order.dropoffArea,
          area: order.dropoffArea || '其他区域',
          order: order
        });
      }
      orderStepsMap[order.id] = templates;
      allTemplates = allTemplates.concat(templates);
    });

    // 如果只有一个等待取餐的单，用默认顺序枚举
    var bestPlan = enumerateAndScore(allTemplates, orders, orderStepsMap, settings, now, currentPosition);

    if (!bestPlan || bestPlan.steps.length === 0) {
      var fallback = buildFallbackPlan(allTemplates, orders, settings, now, currentPosition);
      Store.saveRoutePlan(fallback);
      return fallback;
    }

    bestPlan.generatedAt = now.toISOString();
    Store.saveRoutePlan(bestPlan);
    return bestPlan;
  }

  // --- 枚举排列并评分 ---

  function enumerateAndScore(allTemplates, orders, orderStepsMap, settings, now, currentPosition) {
    // 过滤掉不可行的模板
    if (allTemplates.length === 0) return null;

    var validPermutations = generateValidPermutations(allTemplates, orderStepsMap, orders);
    if (validPermutations.length === 0) return null;

    var bestPlan = null;
    var bestScore = null;

    validPermutations.forEach(function (perm) {
      var plan = evaluatePlan(perm, orders, settings, now, currentPosition);
      var score = scorePlan(plan);

      if (bestScore === null || compareScores(score, bestScore) < 0) {
        bestScore = score;
        bestPlan = plan;
      }
    });

    return bestPlan;
  }

  // --- 生成有效排列 ---

  function generateValidPermutations(templates, orderStepsMap, orders) {
    if (templates.length <= 1) return [templates];

    // 当步骤 ≤ 8 时全枚举 (4单 × 2步 = 2520种排列, 可接受)
    if (templates.length <= 8) {
      return allPermutationsWithConstraints(templates, orderStepsMap);
    }

    // 8 步时用启发式减少枚举
    return heuristicPermutations(templates, orderStepsMap, orders);
  }

  function allPermutationsWithConstraints(templates, orderStepsMap) {
    var results = [];
    var used = new Array(templates.length).fill(false);

    function backtrack(current) {
      if (current.length === templates.length) {
        results.push(current.slice());
        return;
      }

      for (var i = 0; i < templates.length; i++) {
        if (used[i]) continue;

        var t = templates[i];
        // 约束: 送达步骤不能排在对应取餐步骤之前
        if (t.type === CONFIG.stepType.DROPOFF) {
          var hasPickup = false;
          for (var j = 0; j < current.length; j++) {
            if (current[j].orderId === t.orderId && current[j].type === CONFIG.stepType.PICKUP) {
              hasPickup = true;
              break;
            }
          }
          // 如果该订单需要取餐且还没取
          var orderTemplates = orderStepsMap[t.orderId] || [];
          var needsPickup = false;
          for (var k = 0; k < orderTemplates.length; k++) {
            if (orderTemplates[k].type === CONFIG.stepType.PICKUP) needsPickup = true;
          }
          if (needsPickup && !hasPickup) continue;
        }

        used[i] = true;
        current.push(t);
        backtrack(current);
        current.pop();
        used[i] = false;
      }
    }

    backtrack([]);
    return results;
  }

  function heuristicPermutations(templates, orderStepsMap, orders) {
    // 对 8 步全排列量过大，使用启发式:
    // 1. 已取餐订单的送达优先
    // 2. 同区域任务合并
    // 3. 剩余时间短的优先
    var results = [];

    // 默认启发式顺序
    var heuristic = buildHeuristicOrder(templates, orderStepsMap, orders);
    results.push(heuristic);

    // 交换相邻步骤生成变体
    for (var i = 0; i < heuristic.length - 1; i++) {
      var variant = heuristic.slice();
      var a = variant[i];
      var b = variant[i + 1];

      // 检查交换是否合法
      if (isSwapValid(a, b, variant, i)) {
        variant[i] = b;
        variant[i + 1] = a;
        results.push(variant);
      }
    }

    // 同区域合并变体
    var merged = mergeByArea(heuristic, orders);
    if (merged.length === heuristic.length) {
      results.push(merged);
    }

    return results;
  }

  function buildHeuristicOrder(templates, orderStepsMap, orders) {
    var sorted = templates.slice();

    // 排序优先级: 已取餐送达 > 时间紧的取餐 > 其他
    sorted.sort(function (a, b) {
      // 已取餐的送达优先
      if (a.type === CONFIG.stepType.DROPOFF && b.type === CONFIG.stepType.PICKUP) {
        var aOrder = a.order;
        var bOrder = b.order;
        if (aOrder && aOrder.status === CONFIG.orderStatus.PICKED_UP) return -1;
        if (bOrder && bOrder.status === CONFIG.orderStatus.PICKED_UP) return 1;
      }

      // 剩余时间短的优先
      var aTime = a.order ? (a.order.deadlineMinutes || 30) : 30;
      var bTime = b.order ? (b.order.deadlineMinutes || 30) : 30;
      if (aTime !== bTime) return aTime - bTime;

      // 同订单先取餐后送达
      if (a.orderId === b.orderId) {
        return a.type === CONFIG.stepType.PICKUP ? -1 : 1;
      }

      return 0;
    });

    // 确保取餐在送达之前
    var result = [];
    var orderPickupDone = {};

    sorted.forEach(function (t) {
      if (t.type === CONFIG.stepType.DROPOFF) {
        var needsPickup = false;
        (orderStepsMap[t.orderId] || []).forEach(function (st) {
          if (st.type === CONFIG.stepType.PICKUP) needsPickup = true;
        });
        if (needsPickup && !orderPickupDone[t.orderId]) {
          // 先插入取餐步骤
          (orderStepsMap[t.orderId] || []).forEach(function (st) {
            if (st.type === CONFIG.stepType.PICKUP && !orderPickupDone[t.orderId]) {
              result.push(st);
              orderPickupDone[t.orderId] = true;
            }
          });
        }
      } else {
        if (!orderPickupDone[t.orderId]) {
          orderPickupDone[t.orderId] = true;
        }
      }
      result.push(t);
    });

    return result;
  }

  function isSwapValid(a, b, arr, index) {
    if (a.type === CONFIG.stepType.DROPOFF && b.type === CONFIG.stepType.PICKUP && a.orderId === b.orderId) {
      return false;
    }
    // 检查交换后 b 的取餐是否还在前面
    if (b.type === CONFIG.stepType.DROPOFF) {
      for (var i = 0; i < index; i++) {
        if (arr[i].orderId === b.orderId && arr[i].type === CONFIG.stepType.PICKUP) {
          return true;
        }
      }
      // 该订单是否需要取餐
      var needsPickup = false;
      for (var j = 0; j < arr.length; j++) {
        if (arr[j].orderId === b.orderId && arr[j].type === CONFIG.stepType.PICKUP) {
          needsPickup = true;
        }
      }
      if (!needsPickup) return true;
      return false;
    }
    return true;
  }

  function mergeByArea(templates, orders) {
    // 简单合并: 同区域任务放一起
    var result = templates.slice();
    for (var i = 0; i < result.length - 1; i++) {
      for (var j = i + 1; j < result.length; j++) {
        if (result[i].area === result[j].area && result[i].orderId !== result[j].orderId) {
          // 检查取餐/送达约束
          var canMove = true;
          var moved = result[j];
          for (var k = 0; k < i; k++) {
            if (result[k].orderId === moved.orderId && result[k].type === CONFIG.stepType.PICKUP && moved.type === CONFIG.stepType.DROPOFF) {
              canMove = false;
            }
          }
          if (canMove) {
            result.splice(j, 1);
            result.splice(i + 1, 0, moved);
            break;
          }
        }
      }
    }
    return result;
  }

  // --- 评估计划 ---

  function evaluatePlan(stepTemplates, orders, settings, now, currentPosition) {
    var steps = [];
    var currentArea = currentPosition || (stepTemplates.length > 0 ? stepTemplates[0].area : '其他区域');
    var clock = 0; // 当前累计时间(分钟)
    var pickupWait = settings.pickupWaitMinutes || 5;
    var dropoffTime = settings.dropoffMinutes || 3;

    // 记录每单的取餐完成时间
    var orderPickupTimes = {};

    stepTemplates.forEach(function (tmpl, idx) {
      var travelTime = getTravelTime(currentArea, tmpl.area);

      var duration;
      if (tmpl.type === CONFIG.stepType.PICKUP) {
        duration = pickupWait;
      } else {
        duration = dropoffTime;
      }

      var arrivalAt = clock + travelTime;
      var finishAt = arrivalAt + duration;

      var order = tmpl.order;
      var deadlineMinutes = order ? (order.deadlineMinutes || 30) : 30;

      // 计算该步骤完成后的缓冲时间
      var safetyBuffer = deadlineMinutes - finishAt;
      if (tmpl.type === CONFIG.stepType.PICKUP) {
        orderPickupTimes[tmpl.orderId] = finishAt;
        // 取餐步骤的缓冲看取餐截止时间
        // 简化：取餐的缓冲更宽松，看送达时间
        var estimatedDropoffTime = finishAt + getTravelTime(tmpl.area, order.dropoffArea || '其他区域') + dropoffTime;
        safetyBuffer = deadlineMinutes - estimatedDropoffTime;
      }

      steps.push({
        id: 's_' + idx,
        orderId: tmpl.orderId,
        type: tmpl.type,
        locationName: tmpl.locationName,
        area: tmpl.area,
        sequence: idx + 1,
        estimatedArrivalAt: arrivalAt,
        estimatedFinishAt: finishAt,
        estimatedDurationMinutes: duration + travelTime,
        safetyBufferAfterStep: Math.round(safetyBuffer)
      });

      clock = finishAt;
      currentArea = tmpl.area;
    });

    // 计算整体指标
    var estimatedTotalMinutes = clock;
    var estimatedCompletionAt = new Date(now.getTime() + clock * 60000).toISOString();

    var minBuffer = Infinity;
    steps.forEach(function (s) {
      if (s.safetyBufferAfterStep < minBuffer) minBuffer = s.safetyBufferAfterStep;
    });

    // 找风险最高的订单
    var highestRiskOrderId = null;
    var highestRisk = -Infinity;
    var orderBuffers = {};

    orders.forEach(function (order) {
      var orderSteps_ = steps.filter(function (s) { return s.orderId === order.id; });
      var lastBuffer = orderSteps_.length > 0 ? orderSteps_[orderSteps_.length - 1].safetyBufferAfterStep : 0;
      orderBuffers[order.id] = lastBuffer;
      var risk = -lastBuffer;
      if (risk > highestRisk) {
        highestRisk = risk;
        highestRiskOrderId = order.id;
      }
    });

    // 检查是否有超时
    var lateOrders = [];
    orders.forEach(function (order) {
      var deadline = order.deadlineMinutes || 30;
      var dropoffStep = null;
      for (var i = steps.length - 1; i >= 0; i--) {
        if (steps[i].orderId === order.id && steps[i].type === CONFIG.stepType.DROPOFF) {
          dropoffStep = steps[i];
          break;
        }
      }
      if (dropoffStep && dropoffStep.estimatedFinishAt > deadline) {
        lateOrders.push({
          orderId: order.id,
          orderName: order.orderName,
          lateMinutes: Math.round(dropoffStep.estimatedFinishAt - deadline)
        });
      }
    });

    var hasLateOrders = lateOrders.length > 0;
    var isFallbackPlan = hasLateOrders && !hasAlternativePlan(steps, orders);

    return {
      id: 'rp_' + Date.now(),
      generatedAt: now.toISOString(),
      orderIds: orders.map(function (o) { return o.id; }),
      steps: steps,
      estimatedTotalMinutes: estimatedTotalMinutes,
      estimatedCompletionAt: estimatedCompletionAt,
      minimumSafetyBufferMinutes: minBuffer === Infinity ? 0 : Math.round(minBuffer),
      highestRiskOrderId: highestRiskOrderId,
      hasLateOrders: hasLateOrders,
      lateOrderIds: lateOrders.map(function (l) { return l.orderId; }),
      lateOrders: lateOrders,
      reason: hasLateOrders ? '部分订单预计超时' : '全部订单预计按时完成',
      isFallbackPlan: isFallbackPlan
    };
  }

  // --- 评分函数 ---

  function scorePlan(plan) {
    return {
      lateCount: plan.lateOrders.length,
      totalLateMinutes: plan.lateOrders.reduce(function (sum, l) { return sum + l.lateMinutes; }, 0),
      minBuffer: plan.minimumSafetyBufferMinutes,
      totalTime: plan.estimatedTotalMinutes,
      stepCount: plan.steps.length
    };
  }

  // compareScores: 返回负数表示 a 更好
  function compareScores(a, b) {
    // 第一优先级: 超时订单数
    if (a.lateCount !== b.lateCount) return a.lateCount - b.lateCount;

    // 第二优先级: 总超时分钟数
    if (a.totalLateMinutes !== b.totalLateMinutes) return a.totalLateMinutes - b.totalLateMinutes;

    // 第三优先级: 最低安全缓冲时间(越大越好)
    if (a.minBuffer !== b.minBuffer) return b.minBuffer - a.minBuffer;

    // 第四优先级: 总耗时(越小越好)
    if (a.totalTime !== b.totalTime) return a.totalTime - b.totalTime;

    return 0;
  }

  function hasAlternativePlan(steps, orders) {
    return false;
  }

  function createEmptyPlan(now) {
    return {
      id: 'rp_empty',
      generatedAt: now.toISOString(),
      orderIds: [],
      steps: [],
      estimatedTotalMinutes: 0,
      estimatedCompletionAt: null,
      minimumSafetyBufferMinutes: 0,
      highestRiskOrderId: null,
      hasLateOrders: false,
      lateOrderIds: [],
      lateOrders: [],
      reason: '无进行中订单',
      isFallbackPlan: false
    };
  }

  function buildFallbackPlan(templates, orders, settings, now, currentPosition) {
    var plan = evaluatePlan(templates, orders, settings, now, currentPosition);
    plan.isFallbackPlan = true;
    plan.reason = '当前无完全安全路线，以下为风险最低方案';
    return plan;
  }

  // --- 公共API: 事件驱动的自动规划 ---

  function onOrderAccepted(order) {
    var plan = generatePlan();
    return { order: order, plan: plan };
  }

  function onOrderStatusChanged(orderId, newStatus) {
    var plan = generatePlan();
    return { orderId: orderId, newStatus: newStatus, plan: plan };
  }

  function onOrderEdited(orderId) {
    var plan = generatePlan();
    return { orderId: orderId, plan: plan };
  }

  function onOrderDeleted(orderId) {
    var plan = generatePlan();
    return { orderId: orderId, plan: plan };
  }

  function onSettingsChanged() {
    var plan = generatePlan();
    return { plan: plan };
  }

  return {
    generatePlan: generatePlan,
    getTravelTime: getTravelTime,
    onOrderAccepted: onOrderAccepted,
    onOrderStatusChanged: onOrderStatusChanged,
    onOrderEdited: onOrderEdited,
    onOrderDeleted: onOrderDeleted,
    onSettingsChanged: onSettingsChanged
  };
})();
