/* ============================================
   蜂鸟众包辅助决策工具 - 订单逻辑
   接单判断、数据校验
   ============================================ */

var OrderManager = (function () {
  'use strict';

  // 判断订单是否建议接单
  function evaluateOrder(order) {
    var result = {
      recommend: true,
      level: 'safe',
      reasons: [],
      priceLevel: 'ok',
      riskLevel: 'low'
    };

    // 规则1: 价格低于最低可接受价格
    if (order.price < CONFIG.MIN_ORDER_PRICE) {
      result.recommend = false;
      result.priceLevel = 'low';
      result.reasons.push('订单金额 ' + order.price + ' 元低于最低可接受价格 ' + CONFIG.MIN_ORDER_PRICE + ' 元');
      result.riskLevel = 'high';
      return result;
    }

    // 规则2: 价格 >= MIN_ORDER_PRICE 时，继续其他风险判断
    var settings = Store.getSettings();
    var reasons = [];

    // 距离判断
    if (order.distanceKm && order.distanceKm > CONFIG.thresholds.farDistanceKm) {
      reasons.push('距离较远 (' + order.distanceKm + 'km)');
      result.riskLevel = 'medium';
    }

    // 时间判断
    if (order.deadlineMinutes && order.deadlineMinutes < CONFIG.thresholds.lowTimeMinutes) {
      reasons.push('剩余时间紧张 (' + order.deadlineMinutes + '分钟)');
      result.riskLevel = Math.maxRisk(result.riskLevel, 'medium');
    }

    // 持单量判断
    var activeCount = Store.getInProgressOrders().length;
    if (activeCount >= CONFIG.thresholds.highMultiOrderCount) {
      reasons.push('当前持有 ' + activeCount + ' 单，持单量较高');
      result.riskLevel = Math.maxRisk(result.riskLevel, 'medium');
    }

    // 已达上限
    if (activeCount >= CONFIG.MAX_ACTIVE_ORDERS) {
      result.recommend = false;
      reasons.push('已达最大持单量 (' + CONFIG.MAX_ACTIVE_ORDERS + ' 单)');
      result.riskLevel = 'high';
    }

    if (reasons.length > 0) {
      result.reasons = reasons;
    }

    if (result.riskLevel === 'high') {
      result.recommend = false;
    }

    return result;
  }

  function maxRisk(a, b) {
    var levels = { low: 0, medium: 1, high: 2 };
    return (levels[a] >= levels[b]) ? a : b;
  }

  // 校验订单数据 (isNew=true 时检查持单上限)
  function validateOrder(order, isNew) {
    var errors = [];

    if (!order.orderName || order.orderName.trim() === '') {
      errors.push('订单名称不能为空');
    }

    if (!order.shopName || order.shopName.trim() === '') {
      errors.push('商家名称不能为空');
    }

    if (order.price === undefined || order.price === null || isNaN(order.price)) {
      errors.push('订单金额必须为数字');
    } else if (order.price < 0) {
      errors.push('订单金额不能为负数');
    }

    if (order.deadlineMinutes === undefined || order.deadlineMinutes === null ||
        isNaN(order.deadlineMinutes) || order.deadlineMinutes <= 0) {
      errors.push('截止时间必须为正数(分钟)');
    }

    // 仅新增时检查进行中订单数量上限
    if (isNew) {
      var activeCount = Store.getInProgressOrders().length;
      if (activeCount >= CONFIG.MAX_ACTIVE_ORDERS) {
        errors.push('当前进行中订单已达上限 (' + CONFIG.MAX_ACTIVE_ORDERS + ' 单)');
      }
    }

    return {
      valid: errors.length === 0,
      errors: errors
    };
  }

  // 默认值补充
  function normalizeOrder(order) {
    return {
      orderName: order.orderName || '',
      shopName: order.shopName || '',
      shopArea: order.shopArea || order.shopArea || '其他区域',
      dropoffArea: order.dropoffArea || '其他区域',
      price: parseFloat(order.price) || 0,
      deadlineMinutes: parseInt(order.deadlineMinutes) || 30,
      distanceKm: order.distanceKm ? parseFloat(order.distanceKm) : null,
      shopToDropoffMinutes: order.shopToDropoffMinutes ? parseInt(order.shopToDropoffMinutes) : null,
      note: order.note || '',
      status: order.status || CONFIG.orderStatus.PENDING
    };
  }

  // 确认接单
  function acceptOrder(order) {
    var normalized = normalizeOrder(order);
    var validation = validateOrder(normalized, true);

    if (!validation.valid) {
      return { success: false, errors: validation.errors };
    }

    // 最低价格检查
    if (normalized.price < CONFIG.MIN_ORDER_PRICE) {
      return {
        success: false,
        errors: ['订单金额 ' + normalized.price + ' 元低于最低可接受价格 ' + CONFIG.MIN_ORDER_PRICE + ' 元，不建议接单']
      };
    }

    // 进行中订单数量检查
    var activeCount = Store.getInProgressOrders().length;
    if (activeCount >= CONFIG.MAX_ACTIVE_ORDERS) {
      return {
        success: false,
        errors: ['当前进行中订单已达上限 (' + CONFIG.MAX_ACTIVE_ORDERS + ' 单)，请先完成或放弃现有订单']
      };
    }

    normalized.status = CONFIG.orderStatus.ACCEPTED;
    var saved = Store.addOrder(normalized);

    return { success: true, order: saved };
  }

  // 状态变更
  function changeOrderStatus(orderId, newStatus) {
    var validStatuses = [
      CONFIG.orderStatus.PENDING,
      CONFIG.orderStatus.ACCEPTED,
      CONFIG.orderStatus.PICKED_UP,
      CONFIG.orderStatus.DELIVERED,
      CONFIG.orderStatus.ABANDONED
    ];

    if (validStatuses.indexOf(newStatus) === -1) {
      return { success: false, errors: ['无效的状态: ' + newStatus] };
    }

    var order = Store.getOrderById(orderId);
    if (!order) {
      return { success: false, errors: ['订单未找到'] };
    }

    // 状态流转校验
    if (newStatus === CONFIG.orderStatus.PICKED_UP &&
        order.status !== CONFIG.orderStatus.ACCEPTED) {
      return { success: false, errors: ['只能将待取餐订单标记为已取餐'] };
    }

    if (newStatus === CONFIG.orderStatus.DELIVERED &&
        order.status !== CONFIG.orderStatus.PICKED_UP) {
      return { success: false, errors: ['只能将已取餐订单标记为已送达'] };
    }

    var updated = Store.updateOrder(orderId, { status: newStatus });

    return { success: true, order: updated };
  }

  // 接单并自动规划
  function acceptAndPlan(order) {
    var result = acceptOrder(order);
    if (!result.success) return result;

    var plan = Router.generatePlan();
    Store.saveRoutePlan(plan);

    return { success: true, order: result.order, plan: plan };
  }

  return {
    evaluateOrder: evaluateOrder,
    validateOrder: validateOrder,
    normalizeOrder: normalizeOrder,
    acceptOrder: acceptOrder,
    changeOrderStatus: changeOrderStatus,
    acceptAndPlan: acceptAndPlan,
    maxRisk: maxRisk
  };
})();
