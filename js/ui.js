/* ============================================
   蜂鸟众包辅助决策工具 - UI 渲染
   ============================================ */

var UI = (function () {
  'use strict';

  // --- 首页渲染 ---

  function renderHome() {
    var plan = Store.getRoutePlan();
    var orders = Store.getActiveOrders();
    var settings = Store.getSettings();

    renderRouteSection(plan);
    renderOrderSummary(orders, plan);
    renderActiveOrdersList(orders);
  }

  // --- 路线规划区域 ---

  function renderRouteSection(plan) {
    var container = document.getElementById('routeSection');
    if (!container) return;

    if (!plan || plan.steps.length === 0) {
      container.innerHTML =
        '<div class="card route-empty">' +
        '  <div class="route-empty-icon">📍</div>' +
        '  <div class="route-empty-text">暂无路线规划</div>' +
        '  <div class="route-empty-hint">接入订单后将自动规划取送路线</div>' +
        '</div>';
      return;
    }

    var html = '';

    // 规划更新时间
    var genTime = plan.generatedAt ? new Date(plan.generatedAt) : new Date();
    var timeStr = genTime.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    // 警告横幅
    if (plan.isFallbackPlan || plan.hasLateOrders) {
      html +=
        '<div class="alert alert-danger">' +
        '  <div class="alert-title">⚠️ 当前无完全安全路线，以下为风险最低方案。</div>';
      if (plan.lateOrders && plan.lateOrders.length > 0) {
        plan.lateOrders.forEach(function (lo) {
          html += '<div class="alert-item">预计超时订单: ' + lo.orderName + ' (超时约 ' + lo.lateMinutes + ' 分钟)</div>';
        });
      }
      html +=
        '  <div class="alert-actions">' +
        '    <span>建议优先处理高风险订单</span>' +
        '    <span> | 建议联系顾客或平台</span>' +
        '    <span> | 不建议继续接新单</span>' +
        '  </div>' +
        '</div>';
    }

    // 下一步任务
    var nextStep = plan.steps[0];
    var nextTypeLabel = nextStep.type === CONFIG.stepType.PICKUP ? '取餐' : '送达';
    var nextIcon = nextStep.type === CONFIG.stepType.PICKUP ? '🏪' : '📦';

    html +=
      '<div class="next-step">' +
      '  <div class="next-step-label">下一步</div>' +
      '  <div class="next-step-content">' +
      '    <span class="next-step-icon">' + nextIcon + '</span>' +
      '    <span class="next-step-text">前往 ' + nextStep.locationName + ' ' + nextTypeLabel + '</span>' +
      '  </div>' +
      '  <div class="next-step-eta">预计到达: ' + formatMinutes(nextStep.estimatedArrivalAt) + ' | 预计完成: ' + formatMinutes(nextStep.estimatedFinishAt) + '</div>' +
      '</div>';

    // 完整路线
    html += '<div class="full-route">';
    html += '<div class="section-title">完整路线</div>';
    html += '<ol class="route-list">';

    plan.steps.forEach(function (step) {
      var typeLabel = step.type === CONFIG.stepType.PICKUP ? '取餐' : '送达';
      var typeClass = step.type === CONFIG.stepType.PICKUP ? 'badge-pickup' : 'badge-dropoff';
      var order = Store.getOrderById(step.orderId);
      var orderName = order ? order.orderName : '未知订单';
      var bufferWarning = '';
      if (step.safetyBufferAfterStep < 0) {
        bufferWarning = ' <span class="text-danger">(超时 ' + Math.abs(step.safetyBufferAfterStep) + '分)</span>';
      } else if (step.safetyBufferAfterStep < 10) {
        bufferWarning = ' <span class="text-warning">(缓冲 ' + step.safetyBufferAfterStep + '分)</span>';
      }

      html +=
        '<li class="route-item">' +
        '  <span class="badge ' + typeClass + '">' + typeLabel + '</span>' +
        '  <span class="route-location">' + step.locationName + '</span>' +
        '  <span class="route-order-name">— ' + orderName + '</span>' +
        '  <span class="route-time">到达 ' + formatMinutes(step.estimatedArrivalAt) + ' | 完成 ' + formatMinutes(step.estimatedFinishAt) + '</span>' +
        bufferWarning +
        '</li>';
    });

    html += '</ol></div>';

    // 摘要信息
    html += '<div class="route-summary">';

    if (plan.highestRiskOrderId) {
      var riskOrder = Store.getOrderById(plan.highestRiskOrderId);
      html +=
        '<div class="summary-item summary-danger">' +
        '  <span class="summary-label">⚠ 最高风险订单</span>' +
        '  <span class="summary-value">' + (riskOrder ? riskOrder.orderName : '未知') + '</span>' +
        '</div>';
    }

    html +=
      '<div class="summary-item">' +
      '  <span class="summary-label">最低安全缓冲</span>' +
      '  <span class="summary-value ' + (plan.minimumSafetyBufferMinutes < 10 ? 'text-warning' : '') + '">' +
        plan.minimumSafetyBufferMinutes + ' 分钟</span>' +
      '</div>' +
      '<div class="summary-item">' +
      '  <span class="summary-label">预计全部完成时间</span>' +
      '  <span class="summary-value">' + formatMinutes(plan.estimatedTotalMinutes) + '</span>' +
      '</div>' +
      '<div class="summary-item">' +
      '  <span class="summary-label">规划更新时间</span>' +
      '  <span class="summary-value">' + timeStr + '</span>' +
      '</div>';

    if (plan.reason) {
      html +=
        '<div class="summary-item">' +
        '  <span class="summary-label">规划说明</span>' +
        '  <span class="summary-value">' + plan.reason + '</span>' +
        '</div>';
    }

    html += '</div>';

    // 手动重新规划按钮
    html +=
      '<div class="route-actions">' +
      '  <button class="btn btn-outline btn-block btn-sm" onclick="App.triggerReplan()">🔄 重新规划</button>' +
      '</div>';

    container.innerHTML = html;
  }

  // --- 订单汇总 ---

  function renderOrderSummary(orders, plan) {
    var container = document.getElementById('orderSummary');
    if (!container) return;

    var activeCount = Store.getInProgressOrders().length;
    var pendingPickup = Store.getPendingPickupOrders();
    var pendingDropoff = Store.getPendingDropoffOrders();
    var totalPrice = 0;
    activeCount && orders.forEach(function (o) {
      if (o.status !== 'delivered' && o.status !== 'abandoned') {
        totalPrice += parseFloat(o.price) || 0;
      }
    });

    var completionTime = plan && plan.estimatedTotalMinutes ?
      formatMinutes(plan.estimatedTotalMinutes) : '--';

    container.innerHTML =
      '<div class="summary-cards">' +
      '  <div class="summary-card">' +
      '    <div class="sc-value">' + pendingPickup.length + '</div>' +
      '    <div class="sc-label">待取餐</div>' +
      '  </div>' +
      '  <div class="summary-card">' +
      '    <div class="sc-value">' + pendingDropoff.length + '</div>' +
      '    <div class="sc-label">待送达</div>' +
      '  </div>' +
      '  <div class="summary-card">' +
      '    <div class="sc-value">¥' + totalPrice.toFixed(1) + '</div>' +
      '    <div class="sc-label">持有收入</div>' +
      '  </div>' +
      '  <div class="summary-card">' +
      '    <div class="sc-value">' + completionTime + '</div>' +
      '    <div class="sc-label">预计完成</div>' +
      '  </div>' +
      '</div>';
  }

  // --- 活动订单列表 ---

  function renderActiveOrdersList(orders) {
    var container = document.getElementById('orderListSection');
    if (!container) return;

    var activeOrders = [];
    var completedOrders = [];

    orders.forEach(function (o) {
      if (o.status === CONFIG.orderStatus.DELIVERED || o.status === CONFIG.orderStatus.ABANDONED) {
        completedOrders.push(o);
      } else {
        activeOrders.push(o);
      }
    });

    var html = '';

    if (activeOrders.length === 0) {
      html += '<div class="empty-state">暂无进行中订单</div>';
    } else {
      html += '<div class="section-title">进行中订单 (' + activeOrders.length + '/' + CONFIG.MAX_ACTIVE_ORDERS + ')</div>';
      activeOrders.forEach(function (order) {
        html += renderOrderCard(order);
      });
    }

    if (completedOrders.length > 0) {
      html += '<div class="section-title mt-16">已完成订单</div>';
      completedOrders.forEach(function (order) {
        html += renderOrderCard(order, true);
      });
    }

    container.innerHTML = html;
  }

  function renderOrderCard(order, isCompleted) {
    var statusLabel = getStatusLabel(order.status);
    var statusClass = getStatusClass(order.status);

    var actions = '';
    if (!isCompleted) {
      if (order.status === CONFIG.orderStatus.ACCEPTED) {
        actions =
          '<button class="btn btn-sm btn-primary" onclick="App.markPickedUp(\'' + order.id + '\')">已取餐</button>' +
          '<button class="btn btn-sm btn-outline" onclick="App.abandonOrder(\'' + order.id + '\')">放弃</button>';
      } else if (order.status === CONFIG.orderStatus.PICKED_UP) {
        actions =
          '<button class="btn btn-sm btn-primary" onclick="App.markDelivered(\'' + order.id + '\')">已送达</button>';
      }
      actions +=
        '<button class="btn btn-sm" onclick="App.editOrder(\'' + order.id + '\')">编辑</button>' +
        '<button class="btn btn-sm btn-danger-text" onclick="App.deleteOrderConfirm(\'' + order.id + '\')">删除</button>';
    }

    var priceClass = '';
    if (order.price < CONFIG.MIN_ORDER_PRICE) {
      priceClass = 'price-low';
    }

    var evalResult = OrderManager.evaluateOrder(order);

    return (
      '<div class="order-card ' + (isCompleted ? 'order-completed' : '') + '">' +
      '  <div class="order-header">' +
      '    <span class="order-name">' + escapeHtml(order.orderName) + '</span>' +
      '    <span class="badge ' + statusClass + '">' + statusLabel + '</span>' +
      '  </div>' +
      '  <div class="order-body">' +
      '    <div class="order-row">' +
      '      <span class="order-label">商家</span>' +
      '      <span>' + escapeHtml(order.shopName) + ' (' + (order.shopArea || '--') + ')</span>' +
      '    </div>' +
      '    <div class="order-row">' +
      '      <span class="order-label">送达</span>' +
      '      <span>' + (order.dropoffArea || '--') + '</span>' +
      '    </div>' +
      '    <div class="order-row">' +
      '      <span class="order-label">金额</span>' +
      '      <span class="' + priceClass + '">¥' + order.price.toFixed(1) + '</span>' +
      (order.price < CONFIG.MIN_ORDER_PRICE ? ' <span class="text-danger">不建议接</span>' : '') +
      '    </div>' +
      '    <div class="order-row">' +
      '      <span class="order-label">截止</span>' +
      '      <span>' + (order.deadlineMinutes || '--') + ' 分钟</span>' +
      '    </div>' +
      (evalResult.reasons.length > 0 && !isCompleted ?
        '<div class="order-risk">' + evalResult.reasons.join('; ') + '</div>' : '') +
      '  </div>' +
      (actions ? '<div class="order-actions">' + actions + '</div>' : '') +
      '</div>'
    );
  }

  // --- 新增订单表单 ---

  function renderAddOrderForm() {
    var modal = document.getElementById('orderModal');
    if (!modal) return;
    modal.style.display = 'flex';
    document.getElementById('modalTitle').textContent = '新增订单';
    document.getElementById('orderId').value = '';
    document.getElementById('orderName').value = '';
    document.getElementById('shopName').value = '';
    document.getElementById('shopArea').value = '';
    document.getElementById('dropoffArea').value = '';
    document.getElementById('orderPrice').value = '';
    document.getElementById('deadlineMinutes').value = '';
    document.getElementById('orderDistance').value = '';
    document.getElementById('orderNote').value = '';

    renderAreaOptions('shopArea');
    renderAreaOptions('dropoffArea');
  }

  function renderEditOrderForm(order) {
    var modal = document.getElementById('orderModal');
    if (!modal) return;
    modal.style.display = 'flex';
    document.getElementById('modalTitle').textContent = '编辑订单';
    document.getElementById('orderId').value = order.id;
    document.getElementById('orderName').value = order.orderName || '';
    document.getElementById('shopName').value = order.shopName || '';
    document.getElementById('shopArea').value = order.shopArea || '';
    document.getElementById('dropoffArea').value = order.dropoffArea || '';
    document.getElementById('orderPrice').value = order.price || '';
    document.getElementById('deadlineMinutes').value = order.deadlineMinutes || '';
    document.getElementById('orderDistance').value = order.distanceKm || '';
    document.getElementById('orderNote').value = order.note || '';

    renderAreaOptions('shopArea');
    renderAreaOptions('dropoffArea');
  }

  function renderAreaOptions(selectId) {
    var select = document.getElementById(selectId);
    if (!select) return;
    var currentVal = select.value;
    select.innerHTML = '<option value="">请选择区域</option>';
    CONFIG.areas.forEach(function (area) {
      var selected = area === currentVal ? ' selected' : '';
      select.innerHTML += '<option value="' + area + '"' + selected + '>' + area + '</option>';
    });
  }

  function closeModal() {
    var modal = document.getElementById('orderModal');
    if (modal) modal.style.display = 'none';
  }

  function showConfirmDialog(msg, onConfirm) {
    if (confirm(msg)) {
      onConfirm();
    }
  }

  // --- Toast消息 ---

  function showToast(msg, duration) {
    duration = duration || 2000;
    var existing = document.querySelector('.toast');
    if (existing) existing.parentNode.removeChild(existing);

    var toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = msg;
    document.body.appendChild(toast);
    setTimeout(function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, duration);
  }

  // --- 设置页面渲染 ---

  function renderSettings() {
    var settings = Store.getSettings();
    document.getElementById('travelSpeed').value = settings.travelSpeedKph;
    document.getElementById('pickupWait').value = settings.pickupWaitMinutes;
    document.getElementById('dropoffTime').value = settings.dropoffMinutes;
    document.getElementById('safetyBuffer').value = settings.safetyBufferMinutes;

    var minPriceEl = document.getElementById('minOrderPrice');
    if (minPriceEl) {
      minPriceEl.value = CONFIG.MIN_ORDER_PRICE;
    }

    // 显示当前最低价格
    var priceDisplay = document.getElementById('minPriceDisplay');
    if (priceDisplay) {
      priceDisplay.textContent = '当前最低可接受金额: ¥' + CONFIG.MIN_ORDER_PRICE.toFixed(1);
    }
  }

  // --- 工具函数 ---

  function getStatusLabel(status) {
    var map = {};
    map[CONFIG.orderStatus.PENDING] = '待判断';
    map[CONFIG.orderStatus.ACCEPTED] = '待取餐';
    map[CONFIG.orderStatus.PICKED_UP] = '待送达';
    map[CONFIG.orderStatus.DELIVERED] = '已送达';
    map[CONFIG.orderStatus.ABANDONED] = '已放弃';
    return map[status] || status;
  }

  function getStatusClass(status) {
    var map = {};
    map[CONFIG.orderStatus.PENDING] = 'badge-pending';
    map[CONFIG.orderStatus.ACCEPTED] = 'badge-accepted';
    map[CONFIG.orderStatus.PICKED_UP] = 'badge-picked-up';
    map[CONFIG.orderStatus.DELIVERED] = 'badge-delivered';
    map[CONFIG.orderStatus.ABANDONED] = 'badge-abandoned';
    return map[status] || '';
  }

  function formatMinutes(minutes) {
    if (minutes === null || minutes === undefined || isNaN(minutes)) return '--';
    if (minutes < 60) {
      return Math.round(minutes) + ' 分钟';
    }
    var h = Math.floor(minutes / 60);
    var m = Math.round(minutes % 60);
    return h + ' 小时 ' + m + ' 分钟';
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  return {
    renderHome: renderHome,
    renderRouteSection: renderRouteSection,
    renderOrderSummary: renderOrderSummary,
    renderActiveOrdersList: renderActiveOrdersList,
    renderOrderCard: renderOrderCard,
    renderAddOrderForm: renderAddOrderForm,
    renderEditOrderForm: renderEditOrderForm,
    renderAreaOptions: renderAreaOptions,
    closeModal: closeModal,
    showConfirmDialog: showConfirmDialog,
    showToast: showToast,
    renderSettings: renderSettings,
    getStatusLabel: getStatusLabel,
    getStatusClass: getStatusClass,
    formatMinutes: formatMinutes,
    escapeHtml: escapeHtml
  };
})();
