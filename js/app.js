/* ============================================
   蜂鸟众包辅助决策工具 - 主控制器
   事件绑定、流程协调
   ============================================ */

var App = (function () {
  'use strict';

  function init() {
    // 加载演示数据 (如果无数据)
    Store.loadDemoData();

    // 应用恢复: 重新生成路线
    var activeOrders = Store.getActiveOrders();
    if (activeOrders.length > 0) {
      var plan = Router.generatePlan();
      Store.saveRoutePlan(plan);
    }

    // 初始化语音识别
    VoiceManager.init();

    // 渲染首页
    renderAll();

    // 绑定事件
    bindEvents();
  }

  function renderAll() {
    UI.renderHome();
    UI.renderSettings();
  }

  function bindEvents() {
    // 新增订单按钮
    var addBtn = document.getElementById('addOrderBtn');
    if (addBtn) {
      addBtn.addEventListener('click', function () {
        UI.renderAddOrderForm();
      });
    }

    // 保存订单
    var saveBtn = document.getElementById('saveOrderBtn');
    if (saveBtn) {
      saveBtn.addEventListener('click', handleSaveOrder);
    }

    // 取消按钮
    var cancelBtn = document.getElementById('cancelOrderBtn');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () {
        UI.closeModal();
      });
    }

    // 关闭模态框
    var modalClose = document.getElementById('modalClose');
    if (modalClose) {
      modalClose.addEventListener('click', function () {
        UI.closeModal();
      });
    }

    // 设置保存
    var saveSettingsBtn = document.getElementById('saveSettingsBtn');
    if (saveSettingsBtn) {
      saveSettingsBtn.addEventListener('click', handleSaveSettings);
    }

    // 恢复默认设置
    var resetSettingsBtn = document.getElementById('resetSettingsBtn');
    if (resetSettingsBtn) {
      resetSettingsBtn.addEventListener('click', handleResetSettings);
    }

    // 加载演示数据
    var loadDemoBtn = document.getElementById('loadDemoBtn');
    if (loadDemoBtn) {
      loadDemoBtn.addEventListener('click', handleLoadDemo);
    }

    // 清除所有数据
    var clearAllBtn = document.getElementById('clearAllBtn');
    if (clearAllBtn) {
      clearAllBtn.addEventListener('click', function () {
        UI.showConfirmDialog('确定要清除所有订单数据吗？此操作不可恢复。', function () {
          Store.saveAllOrders([]);
          Store.clearRoutePlan();
          renderAll();
          UI.showToast('已清除所有数据');
        });
      });
    }

    // 标签切换
    var tabs = document.querySelectorAll('.tab-item');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var target = this.getAttribute('data-tab');
        switchTab(target);
      });
    });

    // 键盘关闭模态框
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        UI.closeModal();
      }
    });

    // 点击模态框背景关闭
    var modal = document.getElementById('orderModal');
    if (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target === modal) UI.closeModal();
      });
    }
  }

  // --- 保存订单 ---

  function handleSaveOrder() {
    var orderId = document.getElementById('orderId').value;

    var orderData = {
      orderName: document.getElementById('orderName').value.trim(),
      shopName: document.getElementById('shopName').value.trim(),
      shopArea: document.getElementById('shopArea').value,
      dropoffArea: document.getElementById('dropoffArea').value,
      price: parseFloat(document.getElementById('orderPrice').value) || 0,
      deadlineMinutes: parseInt(document.getElementById('deadlineMinutes').value) || 30,
      distanceKm: document.getElementById('orderDistance').value ? parseFloat(document.getElementById('orderDistance').value) : null,
      note: document.getElementById('orderNote').value.trim()
    };

    // 数据校验 (编辑时不检查持单上限)
    var isNew = !orderId;
    var validation = OrderManager.validateOrder(orderData, isNew);
    if (!validation.valid) {
      UI.showToast(validation.errors.join('; '), 3000);
      return;
    }

    // 最低价格检查
    if (orderData.price < CONFIG.MIN_ORDER_PRICE) {
      var proceed = confirm(
        '⚠️ 订单金额 ¥' + orderData.price.toFixed(1) + ' 低于最低可接受价格 ¥' + CONFIG.MIN_ORDER_PRICE.toFixed(1) + '\n\n' +
        '系统不建议接此订单。\n\n是否仍然保存为待判断状态？'
      );
      if (!proceed) return;
      // 保存为待判断状态
      var pendingOrder = OrderManager.normalizeOrder(orderData);
      pendingOrder.status = CONFIG.orderStatus.PENDING;
      Store.addOrder(pendingOrder);
      UI.closeModal();
      UI.showToast('订单已保存为待判断状态（不建议接单）', 3000);
      renderAll();
      return;
    }

    if (orderId) {
      // 编辑现有订单
      var existing = Store.getOrderById(orderId);
      if (!existing) {
        UI.showToast('订单未找到');
        return;
      }
      Store.updateOrder(orderId, orderData);

      // 如果订单是进行中状态，自动重新规划
      if (existing.status === CONFIG.orderStatus.ACCEPTED || existing.status === CONFIG.orderStatus.PICKED_UP) {
        triggerReplan();
        UI.showToast('订单已更新，线路已重新规划');
      } else {
        UI.showToast('订单已更新');
      }

      UI.closeModal();
      renderAll();
    } else {
      // 新订单：确认接单流程
      var result = OrderManager.acceptAndPlan(orderData);
      if (!result.success) {
        UI.showToast(result.errors.join('; '), 3000);
        return;
      }

      UI.closeModal();
      UI.showToast('线路已重新规划', 2000);
      renderAll();
    }
  }

  // --- 订单操作 ---

  function markPickedUp(orderId) {
    var result = OrderManager.changeOrderStatus(orderId, CONFIG.orderStatus.PICKED_UP);
    if (!result.success) {
      UI.showToast(result.errors.join('; '));
      return;
    }

    // 自动重新规划
    triggerReplan();
    UI.showToast('已取餐，线路已重新规划');
    renderAll();
  }

  function markDelivered(orderId) {
    var result = OrderManager.changeOrderStatus(orderId, CONFIG.orderStatus.DELIVERED);
    if (!result.success) {
      UI.showToast(result.errors.join('; '));
      return;
    }

    // 自动重新规划
    triggerReplan();
    UI.showToast('已送达，线路已更新');
    renderAll();
  }

  function abandonOrder(orderId) {
    UI.showConfirmDialog('确定要放弃此订单吗？', function () {
      var result = OrderManager.changeOrderStatus(orderId, CONFIG.orderStatus.ABANDONED);
      if (!result.success) {
        UI.showToast(result.errors.join('; '));
        return;
      }

      triggerReplan();
      UI.showToast('订单已放弃，线路已重新规划');
      renderAll();
    });
  }

  function editOrder(orderId) {
    var order = Store.getOrderById(orderId);
    if (!order) {
      UI.showToast('订单未找到');
      return;
    }
    UI.renderEditOrderForm(order);
  }

  function deleteOrderConfirm(orderId) {
    UI.showConfirmDialog('确定要删除此订单吗？此操作不可恢复。', function () {
      Store.deleteOrder(orderId);
      triggerReplan();
      UI.showToast('订单已删除，线路已重新规划');
      renderAll();
    });
  }

  // --- 设置操作 ---

  function handleSaveSettings() {
    var settings = {
      travelSpeedKph: parseInt(document.getElementById('travelSpeed').value) || 25,
      pickupWaitMinutes: parseInt(document.getElementById('pickupWait').value) || 5,
      dropoffMinutes: parseInt(document.getElementById('dropoffTime').value) || 3,
      safetyBufferMinutes: parseInt(document.getElementById('safetyBuffer').value) || 10
    };

    // minOrderPrice 是全局配置，显示但不允许在设置中修改
    Store.saveSettings(settings);

    // 设置变更后自动重新规划
    triggerReplan();
    UI.showToast('设置已保存，线路已重新规划');
    renderAll();
  }

  function handleResetSettings() {
    var settings = Store.resetSettings();
    UI.showToast('设置已恢复默认，线路已重新规划');
    triggerReplan();
    renderAll();
  }

  // --- 演示数据 ---

  function handleLoadDemo() {
    UI.showConfirmDialog('加载演示数据将替换当前所有订单，确定继续吗？', function () {
      Store.saveAllOrders([]);
      Store.clearRoutePlan();
      Store.loadDemoData();
      triggerReplan();
      UI.showToast('演示数据已加载');
      renderAll();
    });
  }

  // --- 自动重新规划 ---

  function triggerReplan() {
    var activeOrders = Store.getActiveOrders();
    if (activeOrders.length === 0) {
      var emptyPlan = {
        id: 'rp_empty',
        generatedAt: new Date().toISOString(),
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
      Store.saveRoutePlan(emptyPlan);
      return;
    }

    var plan = Router.generatePlan();
    Store.saveRoutePlan(plan);
    return plan;
  }

  // --- 标签切换 ---

  function switchTab(tabName) {
    var tabs = document.querySelectorAll('.tab-item');
    tabs.forEach(function (t) {
      t.classList.toggle('active', t.getAttribute('data-tab') === tabName);
    });

    var panels = document.querySelectorAll('.tab-panel');
    panels.forEach(function (p) {
      p.style.display = p.id === 'tab-' + tabName ? 'block' : 'none';
    });
  }

  // --- 判断订单 ---

  function evaluateOrderPreview() {
    var price = parseFloat(document.getElementById('orderPrice').value) || 0;
    var resultEl = document.getElementById('evaluateResult');
    if (!resultEl) return;

    if (price < CONFIG.MIN_ORDER_PRICE) {
      resultEl.innerHTML =
        '<span class="text-danger font-bold">不建议接</span>' +
        '<span class="text-secondary"> (低于最低可接受价格 ¥' + CONFIG.MIN_ORDER_PRICE.toFixed(1) + ')</span>';
      resultEl.style.display = 'block';
    } else {
      resultEl.innerHTML = '';
      resultEl.style.display = 'none';
    }
  }

  // 暴露给全局
  document.addEventListener('DOMContentLoaded', function () {
    init();
    initNavigation();
  });

  // 导航初始化
  function initNavigation() {
    var navLinks = document.querySelectorAll('.nav-link[data-nav]');
    navLinks.forEach(function (link) {
      link.addEventListener('click', function (e) {
        e.preventDefault();
        var target = this.getAttribute('data-nav');
        showPage(target);
      });
    });
  }

  function showPage(pageName) {
    var pages = document.querySelectorAll('.app-page');
    pages.forEach(function (p) {
      p.style.display = p.id === 'page-' + pageName ? 'block' : 'none';
    });

    // 更新导航激活状态
    var navLinks = document.querySelectorAll('.nav-link[data-nav]');
    navLinks.forEach(function (l) {
      l.classList.toggle('active', l.getAttribute('data-nav') === pageName);
    });

    if (pageName === 'settings') {
      UI.renderSettings();
    }
    if (pageName === 'home') {
      renderAll();
    }
  }

  // ============================================
  // 语音识别模块
  // ============================================
  var VoiceManager = (function () {
    'use strict';

    var recognition = null;
    var isListening = false;
    var isSupported = false;

    function init() {
      var SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRecognition) {
        isSupported = true;
        recognition = new SpeechRecognition();
        recognition.lang = 'zh-CN';
        recognition.interimResults = false;
        recognition.continuous = false;
        recognition.maxAlternatives = 1;

        recognition.onresult = function (event) {
          var transcript = event.results[0][0].transcript;
          processVoiceInput(transcript);
        };

        recognition.onerror = function (event) {
          isListening = false;
          updateButtonState();
          var statusEl = document.getElementById('voiceStatus');
          if (event.error === 'not-allowed') {
            if (statusEl) statusEl.textContent = '麦克风权限被拒绝，请在系统设置中允许';
          } else if (event.error === 'network') {
            if (statusEl) statusEl.textContent = '网络不可用，语音需要网络连接';
          } else if (event.error === 'aborted') {
            if (statusEl) statusEl.textContent = '';
          } else {
            if (statusEl) statusEl.textContent = '语音识别不可用 (' + event.error + ')';
          }
        };

        recognition.onend = function () {
          isListening = false;
          updateButtonState();
        };

        recognition.onaudiostart = function () {
          var statusEl = document.getElementById('voiceStatus');
          if (statusEl) statusEl.textContent = '正在聆听...';
        };

        recognition.onspeechstart = function () {
          var statusEl = document.getElementById('voiceStatus');
          if (statusEl) statusEl.textContent = '检测到语音...';
        };

        document.getElementById('voiceSection').style.display = 'block';
        bindVoiceButton();
      } else {
        document.getElementById('voiceUnavailable').style.display = 'block';
      }
    }

    function bindVoiceButton() {
      var btn = document.getElementById('voiceBtn');
      if (!btn) return;
      btn.addEventListener('click', function () {
        if (isListening) {
          stopListening();
        } else {
          startListening();
        }
      });
    }

    function startListening() {
      if (!recognition) return;
      try {
        recognition.start();
        isListening = true;
        updateButtonState();
      } catch (e) {
        var statusEl = document.getElementById('voiceStatus');
        if (statusEl) statusEl.textContent = '启动语音失败，请重试';
      }
    }

    function stopListening() {
      if (!recognition) return;
      try {
        recognition.stop();
      } catch (e) {}
      isListening = false;
      updateButtonState();
    }

    function updateButtonState() {
      var btn = document.getElementById('voiceBtn');
      if (!btn) return;
      if (isListening) {
        btn.textContent = '停止录入';
        btn.style.background = '#C62828';
      } else {
        btn.textContent = '语音录入订单';
        btn.style.background = '#1565C0';
      }
    }

    function processVoiceInput(text) {
      var statusEl = document.getElementById('voiceStatus');
      if (statusEl) statusEl.textContent = '识别结果: "' + text + '"';

      // 解析语音输入
      var parsed = parseVoiceOrder(text);

      // 打开订单表单并预填
      UI.renderAddOrderForm();

      if (parsed.shopName) {
        document.getElementById('shopName').value = parsed.shopName;
      }
      if (parsed.shopArea) {
        document.getElementById('shopArea').value = parsed.shopArea;
      }
      if (parsed.dropoffArea) {
        document.getElementById('dropoffArea').value = parsed.dropoffArea;
      }
      if (parsed.price) {
        document.getElementById('orderPrice').value = parsed.price;
      }
      if (parsed.deadlineMinutes) {
        document.getElementById('deadlineMinutes').value = parsed.deadlineMinutes;
      }
      if (parsed.orderName) {
        document.getElementById('orderName').value = parsed.orderName;
      }

      if (statusEl) {
        statusEl.textContent = '已填入表单，请核对后确认接单';
        setTimeout(function () {
          if (statusEl) statusEl.textContent = '';
        }, 3000);
      }
    }

    function parseVoiceOrder(text) {
      var result = {
        orderName: '',
        shopName: '',
        shopArea: '',
        dropoffArea: '',
        price: null,
        deadlineMinutes: null
      };

      // 尝试匹配: 商家名 + 去 + 送达区域
      var shopMatch = text.match(/(.+?)(?:的|去|送到|送达)(.+)/);
      if (shopMatch) {
        result.shopName = shopMatch[1].trim();
        result.dropoffArea = shopMatch[2].replace(/[去送到]$/, '').trim();
      }

      // 匹配金额: XX元 / XX块
      var priceMatch = text.match(/(\d+\.?\d*)\s*[元块]/);
      if (priceMatch) {
        result.price = parseFloat(priceMatch[1]);
      }

      // 匹配时间: XX分钟 / XX分
      var timeMatch = text.match(/(\d+)\s*分/);
      if (timeMatch) {
        result.deadlineMinutes = parseInt(timeMatch[1]);
      }

      // 匹配区域
      CONFIG.areas.forEach(function (area) {
        if (text.indexOf(area) !== -1) {
          if (!result.shopArea) {
            result.shopArea = area;
          } else if (!result.dropoffArea && area !== result.shopArea) {
            result.dropoffArea = area;
          }
        }
      });

      // 订单名称
      if (result.shopName && result.dropoffArea) {
        result.orderName = result.shopName + ' - ' + result.dropoffArea;
      }

      return result;
    }

    return {
      init: init,
      isSupported: function () { return isSupported; },
      startListening: startListening,
      stopListening: stopListening
    };
  })();

  return {
    init: init,
    renderAll: renderAll,
    triggerReplan: triggerReplan,
    handleSaveOrder: handleSaveOrder,
    markPickedUp: markPickedUp,
    markDelivered: markDelivered,
    abandonOrder: abandonOrder,
    editOrder: editOrder,
    deleteOrderConfirm: deleteOrderConfirm,
    evaluateOrderPreview: evaluateOrderPreview
  };
})();
