import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';
import { Download, Printer, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const ViewInvoice = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState(null);
  const [company, setCompany] = useState(null);
  const [customer, setCustomer] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchInvoiceData();
  }, [id]);

  const fetchInvoiceData = async () => {
    try {
      const invoiceRes = await axios.get(`${API}/invoices/${id}`);
      const invoiceData = invoiceRes.data.data;
      setInvoice(invoiceData);

      const [companyRes, customerRes] = await Promise.all([
        axios.get(`${API}/companies/${invoiceData.company_id}`),
        axios.get(`${API}/customers/${invoiceData.customer_id}`),
      ]);
      
      setCompany(companyRes.data.data);
      setCustomer(customerRes.data.data);
    } catch (error) {
      toast.error('Failed to fetch invoice details');
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async () => {
    try {
      const response = await axios.get(`${API}/invoices/${id}/generate-pdf`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `invoice_${invoice.invoice_number}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success('Invoice downloaded successfully');
    } catch (error) {
      toast.error('Failed to download invoice');
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
    }).format(amount || 0);
  };

  const numberToWords = (num) => {
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const teens = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];

    const convertLessThanThousand = (n) => {
      if (n === 0) return '';
      if (n < 10) return ones[n];
      if (n < 20) return teens[n - 10];
      if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + ones[n % 10] : '');
      return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 !== 0 ? ' ' + convertLessThanThousand(n % 100) : '');
    };

    if (num === 0) return 'Zero Rupees Only';
    
    const crore = Math.floor(num / 10000000);
    const lakh = Math.floor((num % 10000000) / 100000);
    const thousand = Math.floor((num % 100000) / 1000);
    const remainder = Math.floor(num % 1000);
    
    let result = '';
    if (crore > 0) result += convertLessThanThousand(crore) + ' Crore ';
    if (lakh > 0) result += convertLessThanThousand(lakh) + ' Lakh ';
    if (thousand > 0) result += convertLessThanThousand(thousand) + ' Thousand ';
    if (remainder > 0) result += convertLessThanThousand(remainder);
    
    return result.trim() + ' Rupees Only';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64" data-testid="invoice-loading">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!invoice || !company || !customer) {
    return <div className="text-center py-12">Invoice not found</div>;
  }

  const isIntraState = company.state === customer.state;

  return (
    <div className="space-y-6" data-testid="view-invoice-page">
      {/* Action Buttons */}
      <div className="no-print flex justify-between items-center">
        <Button className="mb-[10px]" variant="outline" onClick={() => navigate('/invoices')} data-testid="back-btn">
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Invoices
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => navigate(`/invoices/${id}/edit`)} data-testid="edit-btn">
            Edit
          </Button>
          <Button variant="outline" onClick={handlePrint} data-testid="print-btn">
            <Printer className="h-4 w-4 mr-2" />
            Print
          </Button>
          <Button onClick={handleDownload} data-testid="download-pdf-btn">
            <Download className="h-4 w-4 mr-2" />
            Download PDF
          </Button>
        </div>
      </div>

      {/* Invoice Paper */}
      <div className="invoice-paper" data-testid="invoice-paper">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold mb-2">TAX INVOICE</h1>
          <div className="text-sm text-slate-600">ORIGINAL FOR RECIPIENT</div>
        </div>

        {/* Invoice Details */}
        <div className="grid grid-cols-2 gap-4 mb-6 text-sm">
          <div>
            <div className="flex gap-2">
              <span className="font-semibold">Invoice No:</span>
              <span className="font-mono" data-testid="invoice-number">{invoice.invoice_number}</span>
            </div>
          </div>
          <div>
            <div className="flex gap-2">
              <span className="font-semibold">Invoice Date:</span>
              <span data-testid="invoice-date">{invoice.invoice_date}</span>
            </div>
          </div>
          <div>
            <div className="flex gap-2">
              <span className="font-semibold">Due Date:</span>
              <span>{invoice.due_date}</span>
            </div>
          </div>
          <div>
            <div className="flex gap-2">
              <span className="font-semibold">Place of Supply:</span>
              <span>{invoice.place_of_supply}</span>
            </div>
          </div>
        </div>

        {/* Company and Customer Details */}
        <div className="grid grid-cols-2 gap-6 mb-6">
          <div className="border border-slate-300 p-4 rounded">
            <h3 className="font-bold mb-2 text-sm uppercase text-slate-600">From (Supplier)</h3>
            <div className="space-y-1 text-sm">
              <p className="font-bold text-base" data-testid="company-name">{company.name}</p>
              {company.pan && <p className="text-xs">PAN: {company.pan}</p>}
              <p className="text-xs">{company.address}</p>
              <p className="text-xs">{company.city}, {company.state} - {company.pincode}</p>
              <p className="text-xs">Email: {company.email}</p>
              <p className="text-xs">Phone: {company.phone}{company.gstin ? ` | GSTIN: ${company.gstin}` : ''}</p>
            </div>
          </div>
          
          <div className="border border-slate-300 p-4 rounded">
            <h3 className="font-bold mb-2 text-sm uppercase text-slate-600">To (Bill To)</h3>
            <div className="space-y-1 text-sm">
              <p className="font-bold text-base" data-testid="customer-name">{customer.name}</p>
              <p className="text-xs">{customer.address}</p>
              <p className="text-xs">{customer.city}, {customer.state} - {customer.pincode}</p>
              <p className="text-xs">Email: {customer.email}</p>
              <p className="text-xs">Phone: {customer.phone}{customer.gstin ? ` | GSTIN: ${customer.gstin}` : ''}</p>
            </div>
          </div>
        </div>

        {/* Items Table */}
        <div className="mb-6">
          <table className="w-full border-collapse border border-slate-300" data-testid="invoice-items-table">
            <thead className="bg-slate-100">
              <tr>
                <th className="border border-slate-300 px-2 py-2 text-xs font-semibold text-left">S.No</th>
                <th className="border border-slate-300 px-2 py-2 text-xs font-semibold text-left">Description</th>
                <th className="border border-slate-300 px-2 py-2 text-xs font-semibold text-left">HSN/SAC</th>
                <th className="border border-slate-300 px-2 py-2 text-xs font-semibold text-right">Qty</th>
                <th className="border border-slate-300 px-2 py-2 text-xs font-semibold text-left">Unit</th>
                <th className="border border-slate-300 px-2 py-2 text-xs font-semibold text-right">Rate</th>
                {invoice.items.some(item => item.discount_percent > 0) && (
                  <th className="border border-slate-300 px-2 py-2 text-xs font-semibold text-right">Disc %</th>
                )}
                <th className="border border-slate-300 px-2 py-2 text-xs font-semibold text-right">GST %</th>
                <th className="border border-slate-300 px-2 py-2 text-xs font-semibold text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((item, index) => (
                <tr key={index} data-testid="invoice-item-row">
                  <td className="border border-slate-300 px-2 py-2 text-xs">{index + 1}</td>
                  <td className="border border-slate-300 px-2 py-2 text-xs">
                    <div>{item.product_name}</div>
                    {item.custom_label && (
                      <div className="text-xs text-slate-500 italic mt-1">{item.custom_label}</div>
                    )}
                  </td>
                  <td className="border border-slate-300 px-2 py-2 text-xs font-mono">
                    {item.hsn_code || item.sac_code || 'N/A'}
                  </td>
                  <td className="border border-slate-300 px-2 py-2 text-xs text-right">{item.quantity}</td>
                  <td className="border border-slate-300 px-2 py-2 text-xs">{item.unit}</td>
                  <td className="border border-slate-300 px-2 py-2 text-xs text-right">{item.rate.toFixed(2)}</td>
                  {invoice.items.some(item => item.discount_percent > 0) && (
                    <td className="border border-slate-300 px-2 py-2 text-xs text-right">
                      {item.discount_percent > 0 ? `${item.discount_percent}%` : '-'}
                    </td>
                  )}
                  <td className="border border-slate-300 px-2 py-2 text-xs text-right">{item.gst_rate}%</td>
                  <td className="border border-slate-300 px-2 py-2 text-xs text-right">{item.amount.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals */}
        <div className="flex justify-end mb-6">
          <div className="w-1/2 space-y-2 text-sm">
            <div className="flex justify-between">
              <span>Subtotal:</span>
              <span className="font-medium">{formatCurrency(invoice.subtotal)}</span>
            </div>
            
            {invoice.discount_amount > 0 && (
              <div className="flex justify-between">
                <span>Discount on Sales{invoice.discount_type === 'percentage' ? ` (${invoice.discount_percent}%)` : ''}:</span>
                <span className="font-medium">{formatCurrency(invoice.discount_amount)}</span>
              </div>
            )}
            
            <div className="flex justify-between">
              <span>Taxable Amount:</span>
              <span className="font-medium">{formatCurrency(invoice.taxable_amount)}</span>
            </div>
            
            {isIntraState ? (
              <>
                <div className="flex justify-between">
                  <span>CGST:</span>
                  <span className="font-medium">{formatCurrency(invoice.cgst_amount)}</span>
                </div>
                <div className="flex justify-between">
                  <span>SGST:</span>
                  <span className="font-medium">{formatCurrency(invoice.sgst_amount)}</span>
                </div>
              </>
            ) : (
              <div className="flex justify-between">
                <span>IGST:</span>
                <span className="font-medium">{formatCurrency(invoice.igst_amount)}</span>
              </div>
            )}
            
            <div className="flex justify-between border-t pt-2 text-base font-bold">
              <span>Grand Total:</span>
              <span data-testid="invoice-grand-total">{formatCurrency(invoice.grand_total)}</span>
            </div>
          </div>
        </div>

        {/* Amount in Words */}
        <div className="mb-6 p-3 bg-slate-50 rounded">
          <span className="font-semibold text-sm">Amount in Words: </span>
          <span className="text-sm" data-testid="amount-in-words">
            {numberToWords(Math.floor(invoice.grand_total))}
          </span>
        </div>

        {/* Bank Details */}
        {company.bank_name && (
          <div className="mb-6 p-3 border border-slate-300 rounded">
            <h3 className="font-semibold text-sm mb-2">Bank Details</h3>
            <div className="text-xs space-y-1">
              <p>Bank Name: {company.bank_name}</p>
              <p>Account Number: {company.account_number}</p>
              <p>IFSC Code: {company.ifsc_code}</p>
            </div>
          </div>
        )}

        {/* Notes */}
        {invoice.notes && (
          <div className="mb-6">
            <h3 className="font-semibold text-sm mb-2">Notes</h3>
            <p className="text-xs text-slate-600">{invoice.notes}</p>
          </div>
        )}

        {/* HSN Summary Table - Moved to end */}
        <div className="mb-6">
          <h3 className="font-semibold text-sm mb-2">Tax Summary (HSN/SAC-wise)</h3>
          <table className="w-full border-collapse border border-slate-300">
            <thead className="bg-slate-100">
              <tr>
                <th className="border border-slate-300 px-2 py-2 text-xs font-semibold text-left">HSN/SAC</th>
                <th className="border border-slate-300 px-2 py-2 text-xs font-semibold text-right">Taxable Value</th>
                {isIntraState ? (
                  <>
                    <th className="border border-slate-300 px-2 py-2 text-xs font-semibold text-right">CGST</th>
                    <th className="border border-slate-300 px-2 py-2 text-xs font-semibold text-right">SGST</th>
                  </>
                ) : (
                  <th className="border border-slate-300 px-2 py-2 text-xs font-semibold text-right">IGST</th>
                )}
                <th className="border border-slate-300 px-2 py-2 text-xs font-semibold text-right">Total Tax</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                const hsnSummary = {};
                const subtotal = invoice.items.reduce((sum, item) => sum + item.amount, 0);
                const taxableAmount = invoice.taxable_amount;
                
                invoice.items.forEach(item => {
                  const hsnCode = item.hsn_code || item.sac_code || 'N/A';
                  const itemTaxable = (item.amount / subtotal) * taxableAmount;
                  
                  if (!hsnSummary[hsnCode]) {
                    hsnSummary[hsnCode] = {
                      taxable: 0,
                      cgst: 0,
                      sgst: 0,
                      igst: 0,
                      gstRate: item.gst_rate
                    };
                  }
                  
                  hsnSummary[hsnCode].taxable += itemTaxable;
                  
                  if (isIntraState) {
                    hsnSummary[hsnCode].cgst += (itemTaxable * item.gst_rate) / 200;
                    hsnSummary[hsnCode].sgst += (itemTaxable * item.gst_rate) / 200;
                  } else {
                    hsnSummary[hsnCode].igst += (itemTaxable * item.gst_rate) / 100;
                  }
                });
                
                return Object.entries(hsnSummary).map(([hsn, data]) => (
                  <tr key={hsn}>
                    <td className="border border-slate-300 px-2 py-2 text-xs font-mono">{hsn} ({data.gstRate}%)</td>
                    <td className="border border-slate-300 px-2 py-2 text-xs text-right">{formatCurrency(data.taxable)}</td>
                    {isIntraState ? (
                      <>
                        <td className="border border-slate-300 px-2 py-2 text-xs text-right">{formatCurrency(data.cgst)}</td>
                        <td className="border border-slate-300 px-2 py-2 text-xs text-right">{formatCurrency(data.sgst)}</td>
                      </>
                    ) : (
                      <td className="border border-slate-300 px-2 py-2 text-xs text-right">{formatCurrency(data.igst)}</td>
                    )}
                    <td className="border border-slate-300 px-2 py-2 text-xs text-right font-medium">
                      {formatCurrency(data.cgst + data.sgst + data.igst)}
                    </td>
                  </tr>
                ));
              })()}
            </tbody>
          </table>
        </div>

        {/* Payment Status Badge */}
        <div className="flex justify-between items-center pt-6 border-t">
          <div className="text-xs text-slate-500">
            This is a computer-generated invoice and does not require a signature.
          </div>
          <div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wide ${
                invoice.payment_status === 'Paid'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : invoice.payment_status === 'Unpaid'
                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
              data-testid="invoice-payment-status"
            >
              {invoice.payment_status}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ViewInvoice;
