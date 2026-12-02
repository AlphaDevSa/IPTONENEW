export const faqData = [
    {
        category: 'General Questions',
        questions: [
            {
                q: 'What is VoIP?',
                a: 'VoIP stands for Voice over Internet Protocol. It\'s a technology that allows you to make voice calls using a broadband Internet connection instead of a regular (or analog) phone line. It converts your voice into a digital signal that travels over the Internet.'
            },
            {
                q: 'Can I keep my existing phone number?',
                a: 'Yes, in most cases you can. This process is called Local Number Portability (LNP). We can port your existing geographic number from your current provider to our network, so you don\'t lose your business identity.'
            },
            {
                q: 'What kind of internet connection do I need?',
                a: 'For optimal performance, we recommend a stable, high-speed broadband connection like business fibre or high-quality LTE/5G. The quality of your VoIP calls is directly related to the quality of your internet connection.'
            },
        ]
    },
    {
        category: 'Hosted PBX',
        questions: [
            {
                q: 'What is a Hosted PBX?',
                a: 'A Hosted PBX is a cloud-based phone system. Instead of having expensive PBX hardware at your office, all the technology is located in our secure data centers. You access the system and its features via your internet connection using IP phones, softphones on your computer, or a mobile app.'
            },
            {
                q: 'What are the main advantages of a Hosted PBX?',
                a: 'The main advantages are lower upfront costs (no expensive hardware to buy), scalability (easily add or remove users), advanced features (like IVR, call recording, queues), and flexibility (work from anywhere).'
            },
            {
                q: 'What happens if my internet goes down?',
                a: 'Our systems are highly flexible. We can configure call forwarding rules so that if your office internet fails, all incoming calls are automatically rerouted to alternative numbers, such as your mobile phone, ensuring you never miss an important call.'
            }
        ]
    },
    {
        category: 'Billing & Support',
        questions: [
            {
                q: 'What are your contract terms?',
                a: 'Contract terms depend on the service and package. Contact IPT One with the service you are considering to confirm the available term, fees and cancellation conditions before you order.'
            },
            {
                q: 'How can I get technical support?',
                a: 'Email support@iptone.co.za for technical support. IPT One lists current phone and WhatsApp contact details on its Contact page.'
            }
        ]
    }
];

export const serviceFaqData: Record<string, {
    title: string;
    questions: { q: string; a: string }[];
}> = {
    '/support-policy': {
        title: 'Support Policy',
        questions: [
            {
                q: 'What is IPT One’s standard support response time?',
                a: 'IPT One’s standard initial support response target is within 24 hours after a support request is received.',
            },
            {
                q: 'Can a Service Level Agreement provide a faster response?',
                a: 'Where an applicable Service Level Agreement is in place, IPT One’s initial response target may be reduced to within 12 hours, as stated in that agreement.',
            },
            {
                q: 'Does an IPT One SLA change a third-party provider’s response time?',
                a: 'No. A third-party provider’s support remains subject to its standard 24-hour response timeframe, even where an IPT One SLA applies.',
            },
            {
                q: 'Does the response target mean the issue will be resolved within that time?',
                a: 'No. The target covers the initial response, such as acknowledging the request, starting a review or providing an update. Resolution may take longer if investigation or third-party action is required.',
            },
            {
                q: 'How do I contact IPT One Support?',
                a: 'Email support@iptone.co.za or call 0836000152.',
            },
        ],
    },
    '/services/hosted-pbx': {
        title: 'Hosted PBX',
        questions: [
            {
                q: 'What is a Hosted PBX?',
                a: 'A Hosted PBX is a business phone system hosted in the cloud rather than on a PBX server at your office. Staff can use supported IP desk phones, computer softphones or mobile apps over an internet connection.',
            },
            {
                q: 'Can I keep my existing business number?',
                a: 'Existing numbers may be ported to IPT One, subject to number eligibility and porting checks. Ask the team to confirm the process for your number before switching.',
            },
            {
                q: 'Which Hosted PBX platforms can I choose?',
                a: 'IPT One lists VitalPBX, Vodia, UCX, Yeastar, Bicom PBX and hosted extensions. The right platform depends on your users, features and setup; contact the team to compare options.',
            },
        ],
    },
    '/services/sip-trunks': {
        title: 'SIP Trunking',
        questions: [
            {
                q: 'What does a SIP trunk connect?',
                a: 'A SIP trunk connects a compatible business PBX to the public telephone network over an IP connection, as an alternative to traditional analogue or ISDN lines.',
            },
            {
                q: 'Can I use my existing PBX with SIP trunks?',
                a: 'Often, if your PBX supports SIP trunking. IPT One lists compatibility with major IP-PBX platforms; share your PBX make and model so the team can confirm configuration requirements.',
            },
            {
                q: 'How many calls can I make at the same time?',
                a: 'The number of simultaneous calls depends on the channel capacity selected for your SIP trunk. Include your expected call volume in the enquiry so the team can recommend a suitable option.',
            },
            {
                q: 'What SIP Trunk prices are listed?',
                a: 'The page currently lists Monthly Flex at R99 per month and Yearly Saver at R990 per year. Minute bundles are listed separately, and the final service details should be confirmed with IPT One.',
            },
        ],
    },
    '/connectivity/fiber-internet/home': {
        title: 'Home Fibre',
        questions: [
            {
                q: 'Is home fibre available at my address?',
                a: 'Availability depends on the fibre network serving your address. Submit the full address in the availability form and IPT One can check which network and packages are offered there.',
            },
            {
                q: 'What home fibre speeds are available?',
                a: 'The page describes options from 25 Mbps up to 1 Gbps. The speeds and packages you can order depend on the network coverage at your address.',
            },
            {
                q: 'Are a router and installation included?',
                a: 'Some packages include a Wi-Fi router and installation on selected networks; terms apply. Confirm the included equipment and installation terms for the specific package before ordering.',
            },
        ],
    },
    '/connectivity/tarana-wireless': {
        title: 'Tarana Wireless',
        questions: [
            {
                q: 'What Tarana Wireless speeds are listed?',
                a: 'The page lists Business Wireless Tarana options of 50 Mbps, 100 Mbps and 200 Mbps, described as symmetrical speeds. Final availability and service design are confirmed after a location assessment.',
            },
            {
                q: 'Does Tarana Wireless require a traditional point-to-point link?',
                a: 'The service page describes Tarana as an option that does not rely on a traditional point-to-point link or high-site line of sight. A site assessment is still needed to confirm a suitable design.',
            },
            {
                q: 'How do I check Tarana availability?',
                a: 'Submit the service enquiry with the installation address. IPT One reviews the location and requirements before confirming availability, service design and a quote.',
            },
        ],
    },
    '/services/call-center/bpo': {
        title: 'BPO and Outsourced Contact Centres',
        questions: [
            {
                q: 'What services can support my contact centre?',
                a: 'IPT One lists a cloud contact centre platform, mobile CLI numbers and number rotation. These can support inbound, outbound and blended contact centre operations.',
            },
            {
                q: 'Can the platform support both inbound and outbound campaigns?',
                a: 'The contact centre platform is described for inbound support, outbound sales and blended campaigns. Share your call flows and campaign needs so the team can discuss a suitable setup.',
            },
            {
                q: 'Can I keep my current business numbers?',
                a: 'Number porting may be possible depending on the number and provider. Include the numbers and current provider in your enquiry so IPT One can check eligibility and explain the process.',
            },
            {
                q: 'Does IPT One provide outsourced agents?',
                a: 'This page describes contact centre technology and telecom services. If you need staffed outsourcing, mention it in your enquiry so the team can confirm whether that service is available for your requirements.',
            },
            {
                q: 'What is Number Rotation and spam reputation?',
                a: 'Number Rotation automatically switches among numbers in your outbound caller ID pool at configured intervals. Spam-reputation checks look for numbers flagged by services such as Truecaller, helping you identify numbers that may need attention or replacement. These checks do not guarantee that a number will never be marked as spam.',
            },
            {
                q: 'What is Mobile CLI?',
                a: 'CLI means Caller Line Identifier: the number shown to the person receiving your outbound call. A Mobile CLI displays a South African mobile number instead of a landline, withheld or international number. IPT One lists Vodacom 082/076, MTN 083 and network-neutral 077 ranges.',
            },
        ],
    },
};
