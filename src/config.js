/**
 * 年会抽奖配置文件
 * 可以修改此文件来配置奖项和参与者
 */

// 奖项配置
// group: 1 = 第一部分（从下往上抽），2 = 第二部分（从上往下抽）
export const PRIZES_CONFIG = [
    {
        id: 'prize-1',
        name: '特等奖',
        count: 1,  // 抽取数量
        color: '#ff0088',  // 奖项颜色（可选）
        group: 1 
    },
    {
        id: 'prize-2',
        name: '一等奖',
        count: 3,
        color: '#ff8800',
        group: 1
    },
    {
        id: 'prize-3',
        name: '二等奖',
        count: 5,
        color: '#00ff88',
        group: 1
    },
    {
        id: 'prize-4',
        name: '三等奖',
        count: 10,
        color: '#0088ff',
        group: 1
    },
    {
        id: 'prize-5',
        name: '参与奖',
        count: 20,
        color: '#8888ff',
        group: 1
    },
    {
        id: 'prize-6',
        name: '备用',
        count: 10,
        color: '#8888ff',
        group: 2
    }
];

// 参与者列表
export const PARTICIPANTS = [
    { id: '001', name: '张三' },
    { id: '002', name: '李四' },
    { id: '003', name: '王五' },
    { id: '004', name: '赵六' },
    { id: '005', name: '钱七' },
    { id: '006', name: '孙八' },
    { id: '007', name: '周九' },
    { id: '008', name: '吴十' },
    { id: '009', name: '郑十一' },
    { id: '010', name: '王十二' },
    { id: '011', name: '李十三' },
    { id: '012', name: '张十四' },
    { id: '013', name: '刘十五' },
    { id: '014', name: '陈十六' },
    { id: '015', name: '杨十七' },
    { id: '016', name: '黄十八' },
    { id: '017', name: '周十九' },
    { id: '018', name: '吴二十' },
    { id: '019', name: '徐二一' },
    { id: '020', name: '孙二二' },
    { id: '021', name: '马二三' },
    { id: '022', name: '朱二四' },
    { id: '023', name: '胡二五' },
    { id: '024', name: '林二六' },
    { id: '025', name: '郭二七' },
    { id: '026', name: '何二八' },
    { id: '027', name: '高二九' },
    { id: '028', name: '罗三十' },
    { id: '029', name: '郑三一' },
    { id: '030', name: '梁三二' },
    { id: '031', name: '谢三三' },
    { id: '032', name: '宋三四' },
    { id: '033', name: '唐三五' },
    { id: '034', name: '许三六' },
    { id: '035', name: '韩三七' },
    { id: '036', name: '冯三八' },
    { id: '037', name: '邓三九' },
    { id: '038', name: '曹四十' },
    { id: '039', name: '彭四一' },
    { id: '040', name: '曾四二' },
    { id: '041', name: '蔡四三' },
    { id: '042', name: '韦四四' },
    { id: '043', name: '覃四五' },
    { id: '044', name: '蒙四六' },
    { id: '045', name: '蓝四七' },
    { id: '046', name: '玉四八' },
    { id: '047', name: '田四九' },
    { id: '048', name: '任五十' },
    { id: '049', name: '袁五十一' },
    { id: '050', name: '柳五十二' },
    { id: '051', name: '庄五十三' },
    { id: '052', name: '骆五十四' },
    { id: '053', name: '耿五十五' },
    { id: '054', name: '管五十六' },
    { id: '055', name: '卢五十七' },
];

