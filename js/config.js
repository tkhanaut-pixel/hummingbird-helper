/* ============================================
   蜂鸟众包辅助决策工具 - 配置文件
   ============================================ */

var CONFIG = {
  // 最低可接受订单金额
  MIN_ORDER_PRICE: 2.5,

  // 最大同时进行中订单数
  MAX_ACTIVE_ORDERS: 4,

  // 默认设置
  defaults: {
    travelSpeedKph: 25,
    pickupWaitMinutes: 5,
    dropoffMinutes: 3,
    safetyBufferMinutes: 10,
    maxActiveOrders: 4
  },

  // 风险判断阈值
  thresholds: {
    lowTimeMinutes: 15,
    highMultiOrderCount: 3,
    farDistanceKm: 3.0
  },

  // 区域定义
  areas: [
    '华强新天地', '后营商圈', '万达广场', '上东国际',
    '御景园', '开发区', '老城区', '东区', '大学城',
    '高铁站', '市政府', '其他区域'
  ],

  // 订单状态
  orderStatus: {
    PENDING: 'pending',
    ACCEPTED: 'accepted',
    PICKED_UP: 'picked_up',
    DELIVERED: 'delivered',
    ABANDONED: 'abandoned'
  },

  // 步骤类型
  stepType: {
    PICKUP: 'pickup',
    DROPOFF: 'dropoff'
  }
};
