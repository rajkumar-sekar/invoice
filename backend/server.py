from fastapi import FastAPI, APIRouter, HTTPException, Depends
from fastapi.responses import StreamingResponse
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import time
from pathlib import Path
from pydantic import BaseModel, Field, EmailStr, field_validator
from typing import List, Optional
from datetime import datetime, date, timezone, timedelta
from decimal import Decimal
from enum import Enum
from io import BytesIO
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from num2words import num2words
import jwt

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.getenv('MONGO_URL', 'mongodb://localhost:27017')
db_name = os.getenv('DB_NAME', 'invoicedb')
client = AsyncIOMotorClient(mongo_url)
db = client[db_name]

# simple auth settings
SECRET_KEY = os.environ.get('SECRET_KEY', 'supersecret')
ALGORITHM = 'HS256'
# number of minutes before a JWT expires; can be overridden via environment variable
# set to 6 hours (360 minutes) as requested
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv('ACCESS_TOKEN_EXPIRE_MINUTES', '360'))

oauth2_scheme = OAuth2PasswordBearer(tokenUrl='/api/login')

def authenticate_user(username: str, password: str) -> bool:
    return username == 'arun' and password == 'Arun@123'

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=15)
    to_encode.update({'exp': expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

def get_current_user(token: str = Depends(oauth2_scheme)):
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: str = payload.get('sub')
        if username != 'arun':
            raise HTTPException(status_code=401, detail='Not authenticated')
        return {'username': username}
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail='Token expired')
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail='Not authenticated')

# Create the main app
app = FastAPI()

# Add CORS middleware FIRST (before routes) so preflight OPTIONS requests work
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

api_router = APIRouter(prefix="/api")

# login route
@app.post("/api/login")
async def login(form_data: OAuth2PasswordRequestForm = Depends()):
    if not authenticate_user(form_data.username, form_data.password):
        raise HTTPException(status_code=400, detail="Incorrect username or password")
    access_token = create_access_token(
        data={"sub": form_data.username},
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    return {"access_token": access_token, "token_type": "bearer"}


# ============= Models =============

class PaymentStatus(str, Enum):
    PAID = "Paid"
    UNPAID = "Unpaid"
    PARTIAL = "Partial"

class CompanyModel(BaseModel):
    id: Optional[str] = None
    name: str = Field(..., min_length=1)
    gstin: Optional[str] = Field(None, pattern=r'^\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}[Z]{1}[A-Z\d]{1}$')
    pan: Optional[str] = None
    address: str
    city: str
    state: str
    state_code: Optional[str] = Field(None, pattern=r'^\d{2}$')
    pincode: str
    email: Optional[EmailStr] = None
    phone: str = Field(..., pattern=r'^\d{10}$')
    bank_name: Optional[str] = None
    account_number: Optional[str] = None
    ifsc_code: Optional[str] = None
    logo_url: Optional[str] = None
    created_at: Optional[datetime] = None
    
    @field_validator('gstin', 'state_code', 'email', mode='before')
    @classmethod
    def empty_str_to_none(cls, v):
        if v == '' or v is None:
            return None
        return v

class CustomerModel(BaseModel):
    id: Optional[str] = None
    name: str = Field(..., min_length=1)
    gstin: Optional[str] = Field(None, pattern=r'^\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}[Z]{1}[A-Z\d]{1}$')
    address: str
    city: str
    state: str
    state_code: Optional[str] = Field(None, pattern=r'^\d{2}$')
    pincode: str
    email: Optional[EmailStr] = None
    phone: str = Field(..., pattern=r'^\d{10}$')
    created_at: Optional[datetime] = None
    
    @field_validator('gstin', 'state_code', 'email', mode='before')
    @classmethod
    def empty_str_to_none(cls, v):
        if v == '' or v is None:
            return None
        return v

class ProductModel(BaseModel):
    id: Optional[str] = None
    name: str = Field(..., min_length=1)
    description: Optional[str] = None
    hsn_code: Optional[str] = Field(None, pattern=r'^\d{4,8}$')
    sac_code: Optional[str] = Field(None, pattern=r'^\d{6}$')
    unit: str = Field(default="PCS")
    price: float = Field(..., gt=0)
    gst_rate: float = Field(..., ge=0, le=28)
    created_at: Optional[datetime] = None
    
    @field_validator('hsn_code', 'sac_code', mode='before')
    @classmethod
    def empty_str_to_none(cls, v):
        if v == '' or v is None:
            return None
        return v

class InvoiceItemModel(BaseModel):
    product_id: str
    product_name: str
    description: Optional[str] = None
    custom_label: Optional[str] = None
    hsn_code: Optional[str] = None
    sac_code: Optional[str] = None
    quantity: float = Field(..., gt=0)
    unit: str
    rate: float = Field(..., gt=0)
    discount_percent: float = Field(default=0, ge=0, le=100)
    gst_rate: float
    amount: float

class InvoiceModel(BaseModel):
    id: Optional[str] = None
    invoice_number: str
    invoice_date: date
    due_date: date
    company_id: str
    customer_id: str
    place_of_supply: str
    items: List[InvoiceItemModel] = Field(..., min_length=1)
    subtotal: float
    discount_type: str = Field(default="percentage")  # "percentage" or "amount"
    discount_percent: float = Field(default=0, ge=0, le=100)
    discount_amount: float = Field(default=0)
    taxable_amount: float
    cgst_amount: float = Field(default=0)
    sgst_amount: float = Field(default=0)
    igst_amount: float = Field(default=0)
    total_tax: float
    grand_total: float
    payment_status: PaymentStatus = Field(default=PaymentStatus.UNPAID)
    notes: Optional[str] = None
    terms_conditions: Optional[str] = None
    created_at: Optional[datetime] = None

# ============= Helper Functions =============

def generate_invoice_number(company_prefix: str = "INV") -> str:
    """Generate invoice number with format: PREFIX-YYYY-NNN"""
    today = date.today()
    year = today.year
    month = str(today.month).zfill(2)
    # In production, increment from last invoice number
    import random
    seq = random.randint(1, 999)
    return f"{company_prefix}-{year}{month}-{seq:03d}"

def format_currency(amount: float) -> str:
    """Format amount as Indian Rupees"""
    rupee_symbol = '\u20B9'
    return f"{rupee_symbol} {amount:,.2f}"

def number_to_words_indian(amount: float) -> str:
    """Convert number to words in Indian format"""
    try:
        rupees = int(amount)
        paise = int((amount - rupees) * 100)
        rupee_words = num2words(rupees, lang='en').title()
        if paise > 0:
            paise_words = num2words(paise, lang='en').title()
            return f"{rupee_words} Rupees and {paise_words} Paise Only"
        return f"{rupee_words} Rupees Only"
    except:
        return f"Rupees {amount:.2f}"

# ============= PDF Generation =============

class InvoicePDFGenerator:
    def __init__(self):
        self.styles = getSampleStyleSheet()
        self.setup_styles()
    
    def setup_styles(self):
        self.styles.add(ParagraphStyle(
            name='InvoiceTitle',
            fontSize=20,
            fontName='Helvetica-Bold',
            alignment=1,
            spaceAfter=20
        ))
        self.styles.add(ParagraphStyle(
            name='CompanyName',
            fontSize=14,
            fontName='Helvetica-Bold',
            spaceAfter=6
        ))
        # Use existing Normal style or modify it
        if 'InvoiceNormal' not in self.styles:
            self.styles.add(ParagraphStyle(
                name='InvoiceNormal',
                fontSize=9,
                leading=12
            ))
    
    async def generate_pdf(self, invoice: InvoiceModel, company: CompanyModel, customer: CustomerModel) -> BytesIO:
        buffer = BytesIO()
        doc = SimpleDocTemplate(buffer, pagesize=A4, rightMargin=30, leftMargin=30, topMargin=30, bottomMargin=30)
        available_width = doc.width
        
        elements = []
        
        # Title
        title = Paragraph("<b>TAX INVOICE</b>", self.styles['InvoiceTitle'])
        elements.append(title)
        elements.append(Spacer(1, 0.2*inch))
        
        # Invoice metadata
        metadata = [
            ['Invoice No:', invoice.invoice_number, 'Invoice Date:', invoice.invoice_date.strftime('%d-%m-%Y')],
            ['Due Date:', invoice.due_date.strftime('%d-%m-%Y'), 'Place of Supply:', invoice.place_of_supply]
        ]
        meta_table = Table(metadata, colWidths=[1.5*inch, 2*inch, 1.5*inch, 2*inch])
        meta_table.setStyle(TableStyle([
            ('FONTNAME', (0, 0), (-1, -1), 'Helvetica'),
            ('FONTSIZE', (0, 0), (-1, -1), 9),
            ('FONTNAME', (0, 0), (0, -1), 'Helvetica-Bold'),
            ('FONTNAME', (2, 0), (2, -1), 'Helvetica-Bold'),
        ]))
        elements.append(meta_table)
        elements.append(Spacer(1, 0.2*inch))
        
        # Company and Customer details
        supplier_contact_line = f"Phone: {company.phone}"
        if company.gstin:
            supplier_contact_line += f" | GSTIN: {company.gstin}"

        supplier_lines = [
            f"<b>{company.name}</b>",
            f"{company.address}",
            f"{company.city}, {company.state} - {company.pincode}",
        ]
        if company.email:
            supplier_lines.append(f"Email: {company.email}")
        supplier_lines.append(supplier_contact_line)

        customer_lines = [
            f"<b>{customer.name}</b>",
            f"{customer.address}",
            f"{customer.city}, {customer.state} - {customer.pincode}",
        ]
        if customer.email:
            customer_lines.append(f"Email: {customer.email}")
        if customer.phone:
            customer_lines.append(f"Phone: {customer.phone}")
        if customer.gstin:
            customer_lines.append(f"GSTIN: {customer.gstin}")

        party_data = [
            [
                Paragraph('<b>From (Supplier)</b>', self.styles['InvoiceNormal']),
                Paragraph('<b>To (Bill To)</b>', self.styles['InvoiceNormal'])
            ],
            [
                Paragraph(
                    "<br/>".join(supplier_lines),
                    self.styles['InvoiceNormal'],
                ),
                Paragraph(
                    "<br/>".join(customer_lines),
                    self.styles['InvoiceNormal'],
                ),
            ]
        ]
        
        party_table = Table(party_data, colWidths=[available_width / 2.0, available_width / 2.0])
        party_table.setStyle(TableStyle([
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, 0), 10),
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#e0e0e0')),
            ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('FONTSIZE', (0, 1), (-1, -1), 8),
            ('TOPPADDING', (0, 1), (-1, -1), 10),
            ('BOTTOMPADDING', (0, 1), (-1, -1), 10),
            ('BOX', (0, 0), (-1, -1), 1, colors.black),
            ('INNERGRID', (0, 0), (-1, -1), 0.5, colors.grey),
        ]))
        elements.append(party_table)
        elements.append(Spacer(1, 0.2*inch))
        
        # Items table
        has_item_discount = any(item.discount_percent > 0 for item in invoice.items)
        
        if has_item_discount:
            items_data = [['S.No', 'Description', 'HSN/SAC', 'Qty', 'Unit', 'Rate', 'Disc %', 'GST %', 'Amount']]
            col_widths = [
                available_width * 0.06,
                available_width * 0.31,
                available_width * 0.11,
                available_width * 0.08,
                available_width * 0.08,
                available_width * 0.11,
                available_width * 0.08,
                available_width * 0.08,
                available_width * 0.09,
            ]
        else:
            items_data = [['S.No', 'Description', 'HSN/SAC', 'Qty', 'Unit', 'Rate', 'GST %', 'Amount']]
            col_widths = [
                available_width * 0.06,
                available_width * 0.35,
                available_width * 0.12,
                available_width * 0.09,
                available_width * 0.09,
                available_width * 0.11,
                available_width * 0.08,
                available_width * 0.10,
            ]
        
        for idx, item in enumerate(invoice.items, 1):
            # Format product name with custom label if present
            product_desc = item.product_name
            if hasattr(item, 'custom_label') and item.custom_label:
                product_desc = f"{item.product_name}<br/><i><font size='7'>{item.custom_label}</font></i>"
            
            product_para = Paragraph(product_desc, self.styles['BodyText'])
            
            if has_item_discount:
                items_data.append([
                    str(idx),
                    product_para,
                    item.hsn_code or item.sac_code or 'N/A',
                    f"{item.quantity:.2f}",
                    item.unit,
                    f"{item.rate:.2f}",
                    f"{item.discount_percent:.1f}%" if item.discount_percent > 0 else "-",
                    f"{item.gst_rate}%",
                    f"{item.amount:.2f}"
                ])
            else:
                items_data.append([
                    str(idx),
                    product_para,
                    item.hsn_code or item.sac_code or 'N/A',
                    f"{item.quantity:.2f}",
                    item.unit,
                    f"{item.rate:.2f}",
                    f"{item.gst_rate}%",
                    f"{item.amount:.2f}"
                ])
        
        items_table = Table(items_data, colWidths=col_widths)
        items_table.setStyle(TableStyle([
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, 0), 9),
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#333333')),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
            ('ALIGN', (0, 0), (-1, 0), 'CENTER'),
            ('FONTSIZE', (0, 1), (-1, -1), 8),
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ('LEFTPADDING', (0, 0), (-1, -1), 5),
            ('RIGHTPADDING', (0, 0), (-1, -1), 5),
            ('ALIGN', (3, 1), (-1, -1), 'RIGHT'),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f5f5f5')]),
        ]))
        elements.append(items_table)
        elements.append(Spacer(1, 0.15*inch))
        
        # Totals section
        is_intra_state = company.state == customer.state
        
        totals_data = [
            ['', '', 'Subtotal:', f"{invoice.subtotal:.2f}"],
        ]
        
        if invoice.discount_amount > 0:
            discount_label = f'Discount on Sales'
            if hasattr(invoice, 'discount_type') and invoice.discount_type == 'percentage':
                discount_label += f' ({invoice.discount_percent}%)'
            totals_data.append(['', '', discount_label + ':', f"{invoice.discount_amount:.2f}"])
        
        totals_data.append(['', '', 'Taxable Amount:', f"{invoice.taxable_amount:.2f}"])
        
        if is_intra_state:
            totals_data.extend([
                ['', '', 'CGST:', f"{invoice.cgst_amount:.2f}"],
                ['', '', 'SGST:', f"{invoice.sgst_amount:.2f}"],
            ])
        else:
            totals_data.append(['', '', 'IGST:', f"{invoice.igst_amount:.2f}"])
        
        totals_data.append(['', '', 'Grand Total:', f"{invoice.grand_total:.2f}"])
        
        totals_table = Table(totals_data, colWidths=[2*inch, 2.5*inch, 1.5*inch, 1*inch])
        totals_table.setStyle(TableStyle([
            ('FONTSIZE', (0, 0), (-1, -1), 9),
            ('ALIGN', (2, 0), (3, -1), 'RIGHT'),
            ('FONTNAME', (2, -1), (3, -1), 'Helvetica-Bold'),
            ('FONTSIZE', (2, -1), (3, -1), 10),
        ]))
        elements.append(totals_table)
        elements.append(Spacer(1, 0.1*inch))
        
        # Amount in words
        amount_words = Paragraph(f"<b>Amount in Words:</b> {number_to_words_indian(invoice.grand_total)}", self.styles['InvoiceNormal'])
        elements.append(amount_words)
        elements.append(Spacer(1, 0.2*inch))
        
        # Bank details if available
        if company.bank_name:
            bank_info = f"<b>Bank Details:</b><br/>Bank: {company.bank_name}<br/>A/c No: {company.account_number}<br/>IFSC: {company.ifsc_code}"
            elements.append(Paragraph(bank_info, self.styles['InvoiceNormal']))
            elements.append(Spacer(1, 0.1*inch))
        
        # Notes
        if invoice.notes:
            notes = Paragraph(f"<b>Notes:</b> {invoice.notes}", self.styles['InvoiceNormal'])
            elements.append(notes)
            elements.append(Spacer(1, 0.15*inch))
        
        # HSN Summary Table - Moved to end
        hsn_summary = {}
        subtotal = sum(item.amount for item in invoice.items)
        taxable_amount = invoice.taxable_amount
        
        for item in invoice.items:
            hsn_code = item.hsn_code or item.sac_code or 'N/A'
            item_taxable = (item.amount / subtotal) * taxable_amount if subtotal > 0 else 0
            
            if hsn_code not in hsn_summary:
                hsn_summary[hsn_code] = {
                    'taxable': 0,
                    'cgst': 0,
                    'sgst': 0,
                    'igst': 0,
                    'gst_rate': item.gst_rate
                }
            
            hsn_summary[hsn_code]['taxable'] += item_taxable
            
            if is_intra_state:
                hsn_summary[hsn_code]['cgst'] += (item_taxable * item.gst_rate) / 200
                hsn_summary[hsn_code]['sgst'] += (item_taxable * item.gst_rate) / 200
            else:
                hsn_summary[hsn_code]['igst'] += (item_taxable * item.gst_rate) / 100
        
        # Build HSN summary table
        if is_intra_state:
            hsn_data = [['HSN/SAC', 'Taxable Value', 'CGST', 'SGST', 'Total Tax']]
        else:
            hsn_data = [['HSN/SAC', 'Taxable Value', 'IGST', 'Total Tax']]
        
        for hsn_code, data in hsn_summary.items():
            total_tax = data['cgst'] + data['sgst'] + data['igst']
            if is_intra_state:
                hsn_data.append([
                    f"{hsn_code} ({data['gst_rate']}%)",
                    f"{data['taxable']:.2f}",
                    f"{data['cgst']:.2f}",
                    f"{data['sgst']:.2f}",
                    f"{total_tax:.2f}"
                ])
            else:
                hsn_data.append([
                    f"{hsn_code} ({data['gst_rate']}%)",
                    f"{data['taxable']:.2f}",
                    f"{data['igst']:.2f}",
                    f"{total_tax:.2f}"
                ])
        
        if is_intra_state:
            hsn_table = Table(
                hsn_data,
                colWidths=[
                    available_width * 0.28,
                    available_width * 0.20,
                    available_width * 0.17,
                    available_width * 0.17,
                    available_width * 0.18,
                ]
            )
        else:
            hsn_table = Table(
                hsn_data,
                colWidths=[
                    available_width * 0.33,
                    available_width * 0.25,
                    available_width * 0.20,
                    available_width * 0.22,
                ]
            )
        
        hsn_table.setStyle(TableStyle([
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, 0), 9),
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#e0e0e0')),
            ('ALIGN', (0, 0), (0, -1), 'LEFT'),
            ('ALIGN', (1, 0), (-1, -1), 'RIGHT'),
            ('FONTSIZE', (0, 1), (-1, -1), 8),
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ('LEFTPADDING', (0, 0), (-1, -1), 5),
            ('RIGHTPADDING', (0, 0), (-1, -1), 5),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f9f9f9')]),
        ]))
        
        # Add title for HSN summary
        hsn_title = Paragraph("<b>Tax Summary (HSN/SAC-wise)</b>", self.styles['CompanyName'])
        elements.append(hsn_title)
        elements.append(Spacer(1, 0.15*inch))
        elements.append(hsn_table)
        
        doc.build(elements)
        buffer.seek(0)
        return buffer

# ============= API Endpoints =============

# Companies
@api_router.post("/companies")
async def create_company(company: CompanyModel):
    company_dict = company.model_dump(exclude={'id', 'created_at'})
    # Generate custom ID using timestamp
    company_dict['id'] = str(int(time.time() * 1000000))
    company_dict['created_at'] = datetime.now(timezone.utc).isoformat()
    
    # Insert into MongoDB
    await db.companies.insert_one(company_dict)
    
    # Return only the fields we want (exclude MongoDB's _id)
    return {"success": True, "data": {k: v for k, v in company_dict.items() if k != '_id'}}

@api_router.get("/companies")
async def get_companies():
    companies = await db.companies.find({}, {"_id": 0}).to_list(1000)
    return {"success": True, "data": companies}

@api_router.get("/companies/{company_id}")
async def get_company(company_id: str):
    company = await db.companies.find_one({"id": company_id}, {"_id": 0})
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")
    return {"success": True, "data": company}

@api_router.put("/companies/{company_id}")
async def update_company(company_id: str, company: CompanyModel):
    company_dict = company.model_dump(exclude={'id', 'created_at'})
    result = await db.companies.update_one({"id": company_id}, {"$set": company_dict})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Company not found")
    return {"success": True, "message": "Company updated"}

@api_router.delete("/companies/{company_id}")
async def delete_company(company_id: str):
    result = await db.companies.delete_one({"id": company_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Company not found")
    return {"success": True, "message": "Company deleted"}

# Customers
@api_router.post("/customers")
async def create_customer(customer: CustomerModel):
    customer_dict = customer.model_dump(exclude={'id', 'created_at'})
    # Generate custom ID using timestamp
    customer_dict['id'] = str(int(time.time() * 1000000))
    customer_dict['created_at'] = datetime.now(timezone.utc).isoformat()
    
    # Insert into MongoDB
    await db.customers.insert_one(customer_dict)
    
    # Return only the fields we want (exclude MongoDB's _id)
    return {"success": True, "data": {k: v for k, v in customer_dict.items() if k != '_id'}}

@api_router.get("/customers")
async def get_customers():
    customers = await db.customers.find({}, {"_id": 0}).to_list(1000)
    return {"success": True, "data": customers}

@api_router.get("/customers/{customer_id}")
async def get_customer(customer_id: str):
    customer = await db.customers.find_one({"id": customer_id}, {"_id": 0})
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    return {"success": True, "data": customer}

@api_router.put("/customers/{customer_id}")
async def update_customer(customer_id: str, customer: CustomerModel):
    customer_dict = customer.model_dump(exclude={'id', 'created_at'})
    result = await db.customers.update_one({"id": customer_id}, {"$set": customer_dict})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Customer not found")
    return {"success": True, "message": "Customer updated"}

@api_router.delete("/customers/{customer_id}")
async def delete_customer(customer_id: str):
    result = await db.customers.delete_one({"id": customer_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Customer not found")
    return {"success": True, "message": "Customer deleted"}

# Products
@api_router.post("/products")
async def create_product(product: ProductModel):
    product_dict = product.model_dump(exclude={'id', 'created_at'})
    # Generate custom ID using timestamp
    product_dict['id'] = str(int(time.time() * 1000000))
    product_dict['created_at'] = datetime.now(timezone.utc).isoformat()
    
    # Insert into MongoDB
    await db.products.insert_one(product_dict)
    
    # Return only the fields we want (exclude MongoDB's _id)
    return {"success": True, "data": {k: v for k, v in product_dict.items() if k != '_id'}}

@api_router.get("/products")
async def get_products():
    products = await db.products.find({}, {"_id": 0}).to_list(1000)
    return {"success": True, "data": products}

@api_router.get("/products/{product_id}")
async def get_product(product_id: str):
    product = await db.products.find_one({"id": product_id}, {"_id": 0})
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return {"success": True, "data": product}

@api_router.put("/products/{product_id}")
async def update_product(product_id: str, product: ProductModel):
    product_dict = product.model_dump(exclude={'id', 'created_at'})
    result = await db.products.update_one({"id": product_id}, {"$set": product_dict})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Product not found")
    return {"success": True, "message": "Product updated"}

@api_router.delete("/products/{product_id}")
async def delete_product(product_id: str):
    result = await db.products.delete_one({"id": product_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Product not found")
    return {"success": True, "message": "Product deleted"}

# Invoices
@api_router.post("/invoices")
async def create_invoice(invoice: InvoiceModel):
    invoice_dict = invoice.model_dump(exclude={'id', 'created_at'})
    invoice_dict['invoice_date'] = invoice.invoice_date.isoformat()
    invoice_dict['due_date'] = invoice.due_date.isoformat()

    # ensure invoice_number is unique
    existing = await db.invoices.find_one({"invoice_number": invoice_dict.get('invoice_number')})
    if existing:
        raise HTTPException(status_code=400, detail="Invoice number already exists")

    # Generate custom ID using timestamp
    invoice_dict['id'] = str(int(time.time() * 1000000))
    invoice_dict['created_at'] = datetime.now(timezone.utc).isoformat()
    
    # Insert into MongoDB
    await db.invoices.insert_one(invoice_dict)
    
    # Return only the fields we want (exclude MongoDB's _id)
    return {"success": True, "data": {k: v for k, v in invoice_dict.items() if k != '_id'}}

@api_router.get("/invoices")
async def get_invoices():
    invoices = await db.invoices.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return {"success": True, "data": invoices}

@api_router.get("/invoices/{invoice_id}")
async def get_invoice(invoice_id: str):
    invoice = await db.invoices.find_one({"id": invoice_id}, {"_id": 0})
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return {"success": True, "data": invoice}

@api_router.put("/invoices/{invoice_id}")
async def update_invoice(invoice_id: str, invoice: InvoiceModel):
    invoice_dict = invoice.model_dump(exclude={'id', 'created_at'})
    invoice_dict['invoice_date'] = invoice.invoice_date.isoformat()
    invoice_dict['due_date'] = invoice.due_date.isoformat()

    # ensure invoice exists
    result = await db.invoices.update_one({"id": invoice_id}, {"$set": invoice_dict})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return {"success": True, "message": "Invoice updated"}

@api_router.delete("/invoices/{invoice_id}")
async def delete_invoice(invoice_id: str):
    result = await db.invoices.delete_one({"id": invoice_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return {"success": True, "message": "Invoice deleted"}

@api_router.get("/invoices/{invoice_id}/generate-pdf")
async def generate_invoice_pdf(invoice_id: str):
    # Fetch invoice
    invoice_data = await db.invoices.find_one({"id": invoice_id}, {"_id": 0})
    if not invoice_data:
        raise HTTPException(status_code=404, detail="Invoice not found")
    
    # Convert date strings back to date objects
    invoice_data['invoice_date'] = date.fromisoformat(invoice_data['invoice_date'])
    invoice_data['due_date'] = date.fromisoformat(invoice_data['due_date'])
    invoice = InvoiceModel(**invoice_data)
    
    # Fetch company and customer
    company_data = await db.companies.find_one({"id": invoice.company_id}, {"_id": 0})
    customer_data = await db.customers.find_one({"id": invoice.customer_id}, {"_id": 0})
    
    if not company_data or not customer_data:
        raise HTTPException(status_code=404, detail="Company or Customer not found")
    
    company = CompanyModel(**company_data)
    customer = CustomerModel(**customer_data)
    
    # Generate PDF
    pdf_generator = InvoicePDFGenerator()
    pdf_buffer = await pdf_generator.generate_pdf(invoice, company, customer)
    
    filename = f"invoice_{invoice.invoice_number.replace('/', '_')}.pdf"
    
    return StreamingResponse(
        iter([pdf_buffer.getvalue()]),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f"attachment; filename={filename}"
        }
    )

@api_router.get("/invoices/stats/summary")
async def get_invoice_summary(start_date: Optional[str] = None, end_date: Optional[str] = None, payment_status: Optional[str] = None):
    query = {}
    
    # If date range is provided, filter by invoice_date
    if start_date and end_date:
        query['invoice_date'] = {'$gte': start_date, '$lte': end_date}
    elif start_date:
        query['invoice_date'] = {'$gte': start_date}
    elif end_date:
        query['invoice_date'] = {'$lte': end_date}
    
    # If payment_status is provided, filter by it
    if payment_status:
        query['payment_status'] = payment_status
    
    invoices = await db.invoices.find(query, {"_id": 0}).to_list(1000)
    
    total_revenue = sum(inv.get('grand_total', 0) for inv in invoices)
    paid_invoices = [inv for inv in invoices if inv.get('payment_status') == 'Paid']
    unpaid_invoices = [inv for inv in invoices if inv.get('payment_status') == 'Unpaid']
    
    total_paid = sum(inv.get('grand_total', 0) for inv in paid_invoices)
    total_outstanding = sum(inv.get('grand_total', 0) for inv in unpaid_invoices)
    total_gst = sum(inv.get('total_tax', 0) for inv in invoices)
    
    return {
        "success": True,
        "data": {
            "total_invoices": len(invoices),
            "total_revenue": total_revenue,
            "total_paid": total_paid,
            "total_outstanding": total_outstanding,
            "total_gst_collected": total_gst
        }
    }

# Root endpoint
@app.get("/")
async def root():
    return {"message": "GST Invoice App API", "status": "running"}


# include api router after all endpoints
app.include_router(api_router, dependencies=[Depends(get_current_user)])

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()