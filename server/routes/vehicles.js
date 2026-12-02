const express = require('express');
const router = express.Router();
const vehicleController = require('../controllers/vehicleController');
const { verifyToken, requirePermission } = require('../middleware/auth');

// Trip & Billing routes (specific paths first)
router.get('/approx-location', verifyToken, requirePermission('vehicles', 'view'), vehicleController.getApproxLocation);
router.get('/reverse-geocode', verifyToken, requirePermission('vehicles', 'view'), vehicleController.reverseGeocode);
router.get('/places', verifyToken, requirePermission('vehicles', 'view'), vehicleController.searchPlaces);
router.get('/distance', verifyToken, requirePermission('vehicles', 'view'), vehicleController.estimateDistance);
router.get('/stats/drivers', verifyToken, requirePermission('vehicles', 'view'), vehicleController.getDriverStats);
router.get('/stats/periods', verifyToken, requirePermission('vehicles', 'view'), vehicleController.getPeriodStats);
router.get('/trips/summary', verifyToken, requirePermission('vehicles', 'view'), vehicleController.getTripSummary);
router.get('/trips', verifyToken, requirePermission('vehicles', 'view'), vehicleController.getTrips);
router.get('/trips/:id', verifyToken, requirePermission('vehicles', 'view'), vehicleController.getTripById);
router.post('/trips', verifyToken, requirePermission('vehicles', 'create'), vehicleController.createTrip);
router.put('/trips/:id', verifyToken, requirePermission('vehicles', 'edit'), vehicleController.updateTrip);
router.post('/trips/:id/generate-bill', verifyToken, requirePermission('vehicles', 'create'), vehicleController.generateTripBill);
router.post('/trips/:id/payments', verifyToken, requirePermission('vehicles', 'edit'), vehicleController.recordTripPayment);
router.delete('/trips/:id', verifyToken, requirePermission('vehicles', 'delete'), vehicleController.deleteTrip);

// Fleet management routes
router.get('/', verifyToken, requirePermission('vehicles', 'view'), vehicleController.getVehicles);
router.post('/', verifyToken, requirePermission('vehicles', 'manage_fleet'), vehicleController.createVehicle);
router.put('/:id', verifyToken, requirePermission('vehicles', 'manage_fleet'), vehicleController.updateVehicle);

module.exports = router;
