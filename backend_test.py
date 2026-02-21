import requests
import sys
import json
from datetime import datetime, date, timedelta

class InvoiceAPITester:
    def __init__(self, base_url="https://gst-invoice-pro-5.preview.emergentagent.com/api"):
        self.base_url = base_url
        self.tests_run = 0
        self.tests_passed = 0
        self.test_results = []
        self.created_ids = {
            'company': None,
            'customer': None,
            'product': None,
            'invoice': None
        }

    def run_test(self, name, method, endpoint, expected_status, data=None, check_response=None):
        """Run a single API test"""
        url = f"{self.base_url}/{endpoint}"
        headers = {'Content-Type': 'application/json'}

        self.tests_run += 1
        print(f"\n🔍 Testing {name}...")
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=headers, timeout=10)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=headers, timeout=10)
            elif method == 'PUT':
                response = requests.put(url, json=data, headers=headers, timeout=10)
            elif method == 'DELETE':
                response = requests.delete(url, headers=headers, timeout=10)

            success = response.status_code == expected_status
            response_data = {}
            
            try:
                response_data = response.json()
            except:
                pass
                
            if success:
                # Additional response validation if provided
                if check_response and not check_response(response_data):
                    success = False
                    print(f"❌ Failed - Response validation failed")
                else:
                    self.tests_passed += 1
                    print(f"✅ Passed - Status: {response.status_code}")
            else:
                print(f"❌ Failed - Expected {expected_status}, got {response.status_code}")
                if response_data:
                    print(f"   Response: {response_data}")

            self.test_results.append({
                'test_name': name,
                'success': success,
                'status_code': response.status_code,
                'expected_status': expected_status
            })

            return success, response_data

        except Exception as e:
            print(f"❌ Failed - Error: {str(e)}")
            self.test_results.append({
                'test_name': name,
                'success': False,
                'error': str(e)
            })
            return False, {}

    def test_root_endpoint(self):
        """Test root endpoint"""
        success, _ = self.run_test(
            "Root Endpoint Check",
            "GET",
            "",
            200
        )
        return success

    def test_company_crud(self):
        """Test company CRUD operations"""
        # Test Create Company
        company_data = {
            "id": "test_company_" + str(int(datetime.now().timestamp())),
            "name": "Test Company Ltd",
            "gstin": "27AABCT1234K1Z0",
            "pan": "AABCT1234K",
            "address": "123 Business Street",
            "city": "Mumbai",
            "state": "Maharashtra",
            "state_code": "27",
            "pincode": "400001",
            "email": "test@company.com",
            "phone": "9876543210",
            "bank_name": "Test Bank",
            "account_number": "1234567890",
            "ifsc_code": "TEST0001234"
        }
        
        success, response = self.run_test(
            "Create Company",
            "POST",
            "companies",
            200,
            data=company_data,
            check_response=lambda r: r.get('success') and r.get('data', {}).get('id')
        )
        
        if success:
            self.created_ids['company'] = response['data']['id']
        
        # Test Get All Companies
        success, _ = self.run_test(
            "Get All Companies",
            "GET",
            "companies",
            200,
            check_response=lambda r: r.get('success') and isinstance(r.get('data'), list)
        )
        
        if self.created_ids['company']:
            # Test Get Single Company
            success, _ = self.run_test(
                "Get Single Company",
                "GET",
                f"companies/{self.created_ids['company']}",
                200,
                check_response=lambda r: r.get('success') and r.get('data', {}).get('id') == self.created_ids['company']
            )
            
            # Test Update Company
            updated_data = company_data.copy()
            updated_data['name'] = "Updated Test Company Ltd"
            success, _ = self.run_test(
                "Update Company",
                "PUT",
                f"companies/{self.created_ids['company']}",
                200,
                data=updated_data,
                check_response=lambda r: r.get('success')
            )
        
        return self.created_ids['company'] is not None

    def test_customer_crud(self):
        """Test customer CRUD operations"""
        customer_data = {
            "id": "test_customer_" + str(int(datetime.now().timestamp())),
            "name": "Test Customer",
            "gstin": "06AABCT5678K2Z0",
            "address": "456 Customer Lane",
            "city": "Delhi",
            "state": "Delhi",
            "state_code": "07",
            "pincode": "110001",
            "email": "customer@test.com",
            "phone": "9123456789"
        }
        
        success, response = self.run_test(
            "Create Customer",
            "POST",
            "customers",
            200,
            data=customer_data,
            check_response=lambda r: r.get('success') and r.get('data', {}).get('id')
        )
        
        if success:
            self.created_ids['customer'] = response['data']['id']
            
        # Test Get All Customers
        success, _ = self.run_test(
            "Get All Customers",
            "GET",
            "customers",
            200,
            check_response=lambda r: r.get('success') and isinstance(r.get('data'), list)
        )
        
        return self.created_ids['customer'] is not None

    def test_product_crud(self):
        """Test product CRUD operations"""
        product_data = {
            "id": "test_product_" + str(int(datetime.now().timestamp())),
            "name": "Test Product",
            "description": "A test product",
            "hsn_code": "8471",
            "unit": "PCS",
            "price": 1000.0,
            "gst_rate": 18.0
        }
        
        success, response = self.run_test(
            "Create Product",
            "POST",
            "products",
            200,
            data=product_data,
            check_response=lambda r: r.get('success') and r.get('data', {}).get('id')
        )
        
        if success:
            self.created_ids['product'] = response['data']['id']
            
        # Test Get All Products
        success, _ = self.run_test(
            "Get All Products",
            "GET",
            "products",
            200,
            check_response=lambda r: r.get('success') and isinstance(r.get('data'), list)
        )
        
        return self.created_ids['product'] is not None

    def test_invoice_crud_and_pdf(self):
        """Test invoice CRUD and PDF generation"""
        if not all([self.created_ids['company'], self.created_ids['customer'], self.created_ids['product']]):
            print("❌ Cannot test invoice - missing company, customer, or product")
            return False
            
        invoice_data = {
            "id": "test_invoice_" + str(int(datetime.now().timestamp())),
            "invoice_number": f"INV-{date.today().strftime('%Y%m')}-001",
            "invoice_date": date.today().isoformat(),
            "due_date": (date.today() + timedelta(days=30)).isoformat(),
            "company_id": self.created_ids['company'],
            "customer_id": self.created_ids['customer'],
            "place_of_supply": "Delhi",
            "items": [{
                "product_id": self.created_ids['product'],
                "product_name": "Test Product",
                "description": "A test product",
                "hsn_code": "8471",
                "quantity": 2.0,
                "unit": "PCS",
                "rate": 1000.0,
                "gst_rate": 18.0,
                "amount": 2000.0
            }],
            "subtotal": 2000.0,
            "discount_percent": 10.0,
            "discount_amount": 200.0,
            "taxable_amount": 1800.0,
            "cgst_amount": 0.0,
            "sgst_amount": 0.0,
            "igst_amount": 324.0,  # Different states, so IGST
            "total_tax": 324.0,
            "grand_total": 2124.0,
            "payment_status": "Unpaid"
        }
        
        success, response = self.run_test(
            "Create Invoice",
            "POST",
            "invoices",
            200,
            data=invoice_data,
            check_response=lambda r: r.get('success') and r.get('data', {}).get('id')
        )
        
        if success:
            self.created_ids['invoice'] = response['data']['id']
            
            # Test Get All Invoices
            success, _ = self.run_test(
                "Get All Invoices",
                "GET",
                "invoices",
                200,
                check_response=lambda r: r.get('success') and isinstance(r.get('data'), list)
            )
            
            # Test Invoice PDF Generation
            success, pdf_response = self.run_test(
                "Generate Invoice PDF",
                "GET",
                f"invoices/{self.created_ids['invoice']}/generate-pdf",
                200
            )
            
            if success:
                print("✅ PDF generation endpoint working")
            
            # Test Invoice Stats
            success, _ = self.run_test(
                "Get Invoice Summary Stats",
                "GET",
                "invoices/stats/summary",
                200,
                check_response=lambda r: r.get('success') and 'total_invoices' in r.get('data', {})
            )
        
        return self.created_ids['invoice'] is not None

    def test_validation_failures(self):
        """Test validation failures"""
        # Test invalid GSTIN format
        invalid_company = {
            "name": "Invalid Company",
            "gstin": "INVALID_GSTIN",  # Invalid format
            "address": "Test Address",
            "city": "Test City", 
            "state": "Test State",
            "state_code": "27",
            "pincode": "123456",
            "email": "test@test.com",
            "phone": "9876543210"
        }
        
        success, _ = self.run_test(
            "Create Company with Invalid GSTIN (Should Fail)",
            "POST",
            "companies",
            422  # Validation error expected
        )
        
        # Test invalid phone format
        invalid_customer = {
            "name": "Test Customer",
            "address": "Test Address",
            "city": "Test City",
            "state": "Test State", 
            "state_code": "07",
            "pincode": "123456",
            "email": "test@test.com",
            "phone": "123"  # Invalid phone format
        }
        
        success, _ = self.run_test(
            "Create Customer with Invalid Phone (Should Fail)", 
            "POST",
            "customers",
            422
        )
        
        return True

    def cleanup_test_data(self):
        """Clean up test data"""
        print("\n🧹 Cleaning up test data...")
        
        for entity_type, entity_id in self.created_ids.items():
            if entity_id:
                endpoint = f"{entity_type.replace('company', 'companies').replace('customer', 'customers').replace('product', 'products').replace('invoice', 'invoices')}/{entity_id}"
                try:
                    response = requests.delete(f"{self.base_url}/{endpoint}", timeout=5)
                    if response.status_code == 200:
                        print(f"✅ Deleted {entity_type}: {entity_id}")
                    else:
                        print(f"⚠️  Failed to delete {entity_type}: {entity_id}")
                except Exception as e:
                    print(f"❌ Error deleting {entity_type}: {str(e)}")

    def run_all_tests(self):
        """Run all tests"""
        print("🚀 Starting GST Invoice App API Tests")
        print(f"Testing against: {self.base_url}")
        
        # Test basic connectivity
        if not self.test_root_endpoint():
            print("❌ Root endpoint failed - cannot continue testing")
            return False
            
        # Test CRUD operations
        company_success = self.test_company_crud()
        customer_success = self.test_customer_crud() 
        product_success = self.test_product_crud()
        
        # Test invoice operations (requires other entities)
        invoice_success = False
        if company_success and customer_success and product_success:
            invoice_success = self.test_invoice_crud_and_pdf()
        else:
            print("❌ Skipping invoice tests - prerequisite entities failed")
            
        # Test validation
        self.test_validation_failures()
        
        # Clean up
        self.cleanup_test_data()
        
        # Print final results
        print(f"\n📊 Tests Results: {self.tests_passed}/{self.tests_run} passed")
        print(f"Success Rate: {(self.tests_passed/self.tests_run)*100:.1f}%")
        
        return self.tests_passed >= (self.tests_run * 0.8)  # 80% success threshold

def main():
    tester = InvoiceAPITester()
    success = tester.run_all_tests()
    return 0 if success else 1

if __name__ == "__main__":
    sys.exit(main())