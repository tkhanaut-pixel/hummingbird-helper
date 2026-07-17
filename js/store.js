/* ============================================
   蜂鸟众包辅助决策工具 - 状态管理
   localStorage 持久化
   ============================================ */

var Store = (function () {
  'use strict';

  var STORAGE_KEY_ORDERS = 'hb_orders';
  var STORAGE_KEY_SETTINGS = 'hb_settings';
  var STORAGE_KEY_ROUTE = 'hb_route';

  // --- 订单 CRUD ---

  function getAllOrders() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY_ORDERS);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function saveAllOrders(orders) {
    localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(orders));
  }

  function getOrderById(id) {
    var orders = getAllOrders();
    for (var i = 0; i < orders.length; i++) {
      if (orders[i].id === id) return orders[i];
    }
    return null;
  }

  function addOrder(order) {
    var orders = getAllOrders();
    order.id = generateId();
    order.createdAt = order.createdAt || new Date().toISOString();
    order.status = order.status || CONFIG.orderStatus.PENDING;
    orders.push(order);
    saveAllOrders(orders);
    return order;
  }

  function updateOrder(id, updates) {
    var orders = getAllOrders();
    for (var i = 0; i < orders.length; i++) {
      if (orders[i].id === id) {
        Object.keys(updates).forEach(function (key) {
          orders[i][key] = updates[key];
        });
        orders[i].updatedAt = new Date().toISOString();
        saveAllOrders(orders);
        return orders[i];
      }
    }
    return null;
  }

  function deleteOrder(id) {
    var orders = getAllOrders();
    var filtered = orders.filter(function (o) { return o.id !== id; });
    saveAllOrders(filtered);
    return filtered;
  }

  // 获取未完成订单 (不包括已送达和已放弃)
  function getActiveOrders() {
    var orders = getAllOrders();
    return orders.filter(function (o) {
      return o.status !== CONFIG.orderStatus.DELIVERED &&
             o.status !== CONFIG.orderStatus.ABANDONED;
    });
  }

  // 获取进行中的订单 (待取餐 + 已取餐)
  function getInProgressOrders() {
    var orders = getAllOrders();
    return orders.filter(function (o) {
      return o.status === CONFIG.orderStatus.ACCEPTED ||
             o.status === CONFIG.orderStatus.PICKED_UP;
    });
  }

  // 获取待取餐订单
  function getPendingPickupOrders() {
    var orders = getAllOrders();
    return orders.filter(function (o) {
      return o.status === CONFIG.orderStatus.ACCEPTED;
    });
  }

  // 获取待送达订单
  function getPendingDropoffOrders() {
    var orders = getAllOrders();
    return orders.filter(function (o) {
      return o.status === CONFIG.orderStatus.PICKED_UP;
    });
  }

  // --- 设置 ---

  function getSettings() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (raw) {
        var saved = JSON.parse(raw);
        var merged = {};
        Object.keys(CONFIG.defaults).forEach(function (k) {
          merged[k] = (saved[k] !== undefined) ? saved[k] : CONFIG.defaults[k];
        });
        return merged;
      }
    } catch (e) {}
    return Object.assign({}, CONFIG.defaults);
  }

  function saveSettings(settings) {
    localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
  }

  function resetSettings() {
    localStorage.removeItem(STORAGE_KEY_SETTINGS);
    return Object.assign({}, CONFIG.defaults);
  }

  // --- 路线规划结果 ---

  function getRoutePlan() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY_ROUTE);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function saveRoutePlan(plan) {
    localStorage.setItem(STORAGE_KEY_ROUTE, JSON.stringify(plan));
  }

  function clearRoutePlan() {
    localStorage.removeItem(STORAGE_KEY_ROUTE);
  }

  // --- 工具函数 ---

  function generateId() {
    return 'o_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
  }

  // 导出演示数据
  function loadDemoData() {
    var existing = getAllOrders();
    if (existing.length > 0) return existing;
    var demos = [
      {
        id: generateId(),
        orderName: '订单 A - 奶茶',
        shopName: '华强新天地蜜雪冰城',
        shopArea: '华强新天地',
        dropoffArea: '上东国际',
        price: 5.0,
        deadlineMinutes: 35,
        status: CONFIG.orderStatus.ACCEPTED,
        createdAt: new Date(Date.now() - 300000).toISOString()
      },
      {
        id: generateId(),
        orderName: '订单 B - 黄焖鸡',
        shopName: '后营商圈黄焖鸡',
        shopArea: '后营商圈',
        dropoffArea: '御景园',
        price: 6.5,
        deadlineMinutes: 40,
        status: CONFIG.orderStatus.ACCEPTED,
        createdAt: new Date(Date.now() - 120000).toISOString()
      }
    ];
    saveAllOrders(demos);
    return demos;
  }

  // --- 暴露 API ---
  return {
    getAllOrders: getAllOrders,
    saveAllOrders: saveAllOrders,
    getOrderById: getOrderById,
    addOrder: addOrder,
    updateOrder: updateOrder,
    deleteOrder: deleteOrder,
    getActiveOrders: getActiveOrders,
    getInProgressOrders: getInProgressOrders,
    getPendingPickupOrders: getPendingPickupOrders,
    getPendingDropoffOrders: getPendingDropoffOrders,
    getSettings: getSettings,
    saveSettings: saveSettings,
    resetSettings: resetSettings,
    getRoutePlan: getRoutePlan,
    saveRoutePlan: saveRoutePlan,
    clearRoutePlan: clearRoutePlan,
    generateId: generateId,
    loadDemoData: loadDemoData
  };
})();
